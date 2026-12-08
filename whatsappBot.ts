import makeWASocket, {
    DisconnectReason,
    initAuthCreds,
    BufferJSON,
    proto,
    fetchLatestBaileysVersion,
    fetchLatestWaWebVersion,
    Browsers,
} from '@whiskeysockets/baileys';
import mongoose from 'mongoose';
import { Boom } from '@hapi/boom';
import QRCode from 'qrcode';
import pino from 'pino';

export type WaStatus =
    | 'initializing'
    | 'qr_ready'
    | 'connected'
    | 'reconnecting'
    | 'disconnected'
    | 'error';

// State management for QR and connection
export let waSocket: any = null;
export let waQrCode: string | null = null;
export let isWaConnected = false;
export let waStatus: WaStatus = 'initializing';
export let waLastError: string | null = null;
export let waConnectedPhone: string | null = null;
export let waConnectedName: string | null = null;

let isConnecting = false;
let isShuttingDown = false;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let consecutiveFailures = 0;

export type BaileysIncomingHandler = (payload: {
    wamid?: string;
    rawPhone: string;
    customerName?: string;
    text: string;
}) => Promise<void>;

let onBaileysIncomingMessage: BaileysIncomingHandler | null = null;
export function setBaileysIncomingHandler(handler: BaileysIncomingHandler) {
    onBaileysIncomingMessage = handler;
}
let activeFlushAuthSaves: (() => Promise<void>) | null = null;

const SESSION_META_ID = 'wa_session_meta';
const logger = pino({ level: 'warn' });

interface SessionMeta {
    manualDisconnected: boolean;
    connectedPhone?: string | null;
    connectedName?: string | null;
    updatedAt?: number;
}

function extractPhoneFromJid(jid?: string | null): string | null {
    if (!jid) return null;
    const raw = String(jid).split('@')[0].split(':')[0].replace(/\D/g, '');
    return raw || null;
}

async function getSessionMeta(): Promise<SessionMeta> {
    try {
        const WhatsAppAuth = mongoose.model('WhatsAppAuth');
        const doc = await WhatsAppAuth.findById(SESSION_META_ID).lean();
        if (doc && (doc as any).data) {
            return JSON.parse((doc as any).data);
        }
    } catch {
        // Ignore parse or DB readiness errors
    }
    return { manualDisconnected: false };
}

async function setSessionMeta(patch: Partial<SessionMeta>): Promise<void> {
    try {
        const current = await getSessionMeta();
        const next: SessionMeta = {
            ...current,
            ...patch,
            updatedAt: Date.now(),
        };
        const WhatsAppAuth = mongoose.model('WhatsAppAuth');
        await WhatsAppAuth.findByIdAndUpdate(
            SESSION_META_ID,
            { data: JSON.stringify(next) },
            { upsert: true }
        );
    } catch (err) {
        console.error('[WhatsApp] Failed updating session metadata:', err);
    }
}

const useMongoDBAuthState = async () => {
    const WhatsAppAuth = mongoose.model('WhatsAppAuth');
    const keyLocks = new Map<string, Promise<void>>();
    const pendingTasks = new Set<Promise<void>>();

    const enqueueByKey = (key: string, fn: () => Promise<void>): Promise<void> => {
        const prev = keyLocks.get(key) || Promise.resolve();
        const next = prev.catch(() => {}).then(fn);
        const tracked = next.finally(() => {
            if (keyLocks.get(key) === next) {
                keyLocks.delete(key);
            }
            pendingTasks.delete(tracked);
        });
        keyLocks.set(key, next);
        pendingTasks.add(tracked);
        return tracked;
    };

    const writeData = async (data: any, id: string) => {
        const serialized = JSON.stringify(data, BufferJSON.replacer);
        await enqueueByKey(id, async () => {
            await WhatsAppAuth.findByIdAndUpdate(id, { data: serialized }, { upsert: true });
        });
    };

    const readData = async (id: string) => {
        const pending = keyLocks.get(id);
        if (pending) {
            await pending.catch(() => {});
        }
        const doc = await WhatsAppAuth.findById(id);
        if (doc) {
            try {
                return JSON.parse((doc as any).data, BufferJSON.reviver);
            } catch {
                return null;
            }
        }
        return null;
    };

    const removeData = async (id: string) => {
        await enqueueByKey(id, async () => {
            await WhatsAppAuth.findByIdAndDelete(id);
        });
    };

    let creds = await readData('creds');
    if (!creds) {
        creds = initAuthCreds();
        await writeData(creds, 'creds');
    }

    return {
        state: {
            creds,
            keys: {
                get: async (type: string, ids: string[]) => {
                    const data: Record<string, any> = {};
                    await Promise.all(
                        ids.map(async id => {
                            let value = await readData(`${type}-${id}`);
                            if (type === 'app-state-sync-key' && value) {
                                value = proto.Message.AppStateSyncKeyData.fromObject(value);
                            }
                            data[id] = value;
                        })
                    );
                    return data;
                },
                set: async (data: Record<string, Record<string, any>>) => {
                    const tasks: Promise<void>[] = [];
                    for (const category in data) {
                        for (const id in data[category]) {
                            const value = data[category][id];
                            const key = `${category}-${id}`;
                            tasks.push(value ? writeData(value, key) : removeData(key));
                        }
                    }
                    await Promise.all(tasks);
                },
                clear: async () => {
                    await WhatsAppAuth.deleteMany({ _id: { $nin: ['creds', SESSION_META_ID] } });
                }
            }
        },
        saveCreds: (update?: any) => {
            if (update && typeof update === 'object') {
                Object.assign(creds, update);
            }
            return writeData(creds, 'creds');
        },
        flushAuthSaves: async () => {
            while (pendingTasks.size > 0) {
                await Promise.all(Array.from(pendingTasks));
            }
        }
    };
};

function clearReconnectTimer() {
    if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
    }
}

function scheduleReconnect(delayMs = 5000) {
    if (isShuttingDown) return;
    clearReconnectTimer();
    reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        if (!isShuttingDown) {
            connectToWhatsApp().catch(err => console.error('[WhatsApp] Reconnect error:', err));
        }
    }, delayMs);
}

function closeExistingSocket() {
    if (waSocket) {
        try {
            waSocket.ev?.removeAllListeners?.('creds.update');
            waSocket.ev?.removeAllListeners?.('connection.update');
            waSocket.ev?.removeAllListeners?.('messages.upsert');
            waSocket.end?.(undefined);
        } catch {
            // Ignore cleanup errors
        }
        waSocket = null;
    }
}

async function clearAuthCredentialsOnly() {
    try {
        await mongoose.model('WhatsAppAuth').deleteMany({ _id: { $ne: SESSION_META_ID } });
    } catch (err) {
        console.error('[WhatsApp] Failed to clear auth credentials:', err);
    }
}

/** Explicitly called only when Admin clicks "Disconnect" in the Admin Panel. */
export async function disconnectWhatsAppSession() {
    clearReconnectTimer();
    await setSessionMeta({
        manualDisconnected: true,
        connectedPhone: null,
        connectedName: null,
    });

    if (activeFlushAuthSaves) {
        await activeFlushAuthSaves().catch(() => {});
    }

    if (waSocket) {
        try {
            waSocket.ev?.removeAllListeners?.('creds.update');
            waSocket.ev?.removeAllListeners?.('connection.update');
            waSocket.ev?.removeAllListeners?.('messages.upsert');
            await Promise.race([
                waSocket.logout?.().catch(() => {}),
                new Promise(resolve => setTimeout(resolve, 2500)),
            ]);
            waSocket.end?.(undefined);
        } catch {
            // Ignore socket logout errors
        }
        waSocket = null;
    }

    isConnecting = false;
    isWaConnected = false;
    waQrCode = null;
    waStatus = 'disconnected';
    waLastError = null;
    waConnectedPhone = null;
    waConnectedName = null;
    consecutiveFailures = 0;

    await clearAuthCredentialsOnly();
    console.log('[WhatsApp] Session explicitly disconnected by admin.');
}

/** Graceful process shutdown hook so DB auth writes flush without logging out or clearing credentials. */
export async function shutdownWhatsAppBot() {
    isShuttingDown = true;
    clearReconnectTimer();
    if (activeFlushAuthSaves) {
        await activeFlushAuthSaves().catch(() => {});
    }
    closeExistingSocket();
    isWaConnected = false;
    console.log('[WhatsApp] Graceful shutdown complete (session preserved in MongoDB).');
}

/** Admin action to connect or force-generate a fresh QR session. */
export async function resetWhatsAppSession() {
    clearReconnectTimer();
    closeExistingSocket();
    isShuttingDown = false;
    isConnecting = false;
    isWaConnected = false;
    waQrCode = null;
    waStatus = 'initializing';
    waLastError = null;
    waConnectedPhone = null;
    waConnectedName = null;
    consecutiveFailures = 0;

    await setSessionMeta({
        manualDisconnected: false,
        connectedPhone: null,
        connectedName: null,
    });
    await clearAuthCredentialsOnly();
    console.log('[WhatsApp] Starting fresh QR session.');
    await connectToWhatsApp();
}

export async function requestWhatsAppPairingCode(phone: string): Promise<string> {
    let formattedPhone = phone.replace(/\D/g, '');
    if (formattedPhone.length === 10) {
        formattedPhone = '91' + formattedPhone;
    }
    if (formattedPhone.length < 11) {
        throw new Error('Please enter a valid phone number with country code (or 10-digit Indian number).');
    }

    await setSessionMeta({ manualDisconnected: false });

    if (!waSocket || isWaConnected || waStatus === 'disconnected') {
        await resetWhatsAppSession();
    } else if (!waQrCode && waSocket.authState?.creds?.registered) {
        await resetWhatsAppSession();
    }

    // Wait up to 8 seconds for socket & QR/pairing readiness
    for (let i = 0; i < 16; i++) {
        if (waSocket && (waQrCode || !waSocket.authState?.creds?.registered)) {
            try {
                const code = await waSocket.requestPairingCode(formattedPhone);
                if (code) {
                    waLastError = null;
                    return code;
                }
            } catch (err: any) {
                if (i === 15) throw err;
            }
        }
        await new Promise(r => setTimeout(r, 500));
    }
    throw new Error('WhatsApp socket is not ready yet. Please click Connect / Generate New QR and try again.');
}

export async function connectToWhatsApp() {
    if (isConnecting || isShuttingDown) return;

    const meta = await getSessionMeta();
    if (meta.manualDisconnected) {
        clearReconnectTimer();
        closeExistingSocket();
        isWaConnected = false;
        waQrCode = null;
        waStatus = 'disconnected';
        waConnectedPhone = null;
        waConnectedName = null;
        return;
    }

    isConnecting = true;
    if (meta.connectedPhone || waConnectedPhone) {
        waStatus = 'reconnecting';
    } else {
        waStatus = 'initializing';
    }

    try {
        closeExistingSocket();
        const { state, saveCreds, flushAuthSaves } = await useMongoDBAuthState();
        activeFlushAuthSaves = flushAuthSaves;

        const hasRegisteredCreds = Boolean(state.creds?.me?.id || state.creds?.registered || meta.connectedPhone);
        if (hasRegisteredCreds) {
            waConnectedPhone = extractPhoneFromJid(state.creds?.me?.id) || meta.connectedPhone || null;
            waConnectedName = state.creds?.me?.name || meta.connectedName || null;
            waStatus = 'reconnecting';
        }

        let version: [number, number, number] | undefined;
        try {
            const latest = await fetchLatestBaileysVersion();
            version = latest.version;
            console.log('[WhatsApp] Using WA Web version:', version, 'isLatest:', latest.isLatest);
        } catch {
            try {
                const fallback = await fetchLatestWaWebVersion({});
                version = fallback.version;
                console.log('[WhatsApp] Using fallback WA Web version:', version);
            } catch {
                console.warn('[WhatsApp] Could not fetch latest WA Web version, using Baileys default');
            }
        }

        const sock = makeWASocket({
            ...(version ? { version } : {}),
            auth: state,
            printQRInTerminal: false,
            logger,
            browser: Browsers.macOS('Chrome'),
            syncFullHistory: false,
            markOnlineOnConnect: false,
            emitOwnEvents: false,
            generateHighQualityLinkPreview: false,
            connectTimeoutMs: 60000,
            defaultQueryTimeoutMs: 60000,
            keepAliveIntervalMs: 20000,
            retryRequestDelayMs: 2000,
            qrTimeout: 45000
        });
        waSocket = sock;

        sock.ev.on('creds.update', (update) => {
            saveCreds(update).catch(err => console.error('[WhatsApp] Failed saving creds:', err));
        });

        sock.ev.on('connection.update', async (update: any) => {
            if (waSocket !== sock || isShuttingDown) return;

            const latestMeta = await getSessionMeta();
            if (latestMeta.manualDisconnected) {
                isWaConnected = false;
                waStatus = 'disconnected';
                return;
            }

            const { connection, lastDisconnect, qr, isNewLogin } = update;

            if (isNewLogin) {
                waQrCode = null;
                waStatus = 'reconnecting';
                waLastError = 'QR Scanned! Completing pairing...';
                console.log('[WhatsApp] QR scanned (isNewLogin). Flushing credentials...');
                await flushAuthSaves();
            }

            if (qr) {
                try {
                    waQrCode = await QRCode.toDataURL(qr);
                    isWaConnected = false;
                    waStatus = 'qr_ready';
                    waLastError = null;
                    consecutiveFailures = 0;
                    console.log('[WhatsApp] Generated QR Code for Admin Panel');
                } catch (err: any) {
                    waLastError = err?.message || 'Failed to generate QR code';
                    waStatus = 'error';
                    console.error('[WhatsApp] QR code generation error:', err);
                }
            }

            if (connection === 'close') {
                isWaConnected = false;
                const statusCode = (lastDisconnect?.error as Boom)?.output?.statusCode;
                const errMsg = lastDisconnect?.error?.message || `Disconnected (code: ${statusCode || 'unknown'})`;
                const isRestartRequired = statusCode === DisconnectReason.restartRequired;
                const isReplaced = statusCode === DisconnectReason.connectionReplaced;
                const isLoggedOut = statusCode === DisconnectReason.loggedOut;
                const isRegistered = Boolean(state.creds?.me?.id || state.creds?.registered || latestMeta.connectedPhone);

                console.log('[WhatsApp] Connection closed due to', lastDisconnect?.error, ', statusCode:', statusCode, ', registered:', isRegistered);

                if (isRestartRequired) {
                    // Normal immediate restart step right after QR pairing (515)
                    waQrCode = null;
                    waStatus = 'reconnecting';
                    waLastError = null;
                    consecutiveFailures = 0;
                    await flushAuthSaves();
                    scheduleReconnect(400);
                } else if (isLoggedOut && !isRegistered) {
                    // Unpaired / cancelled before finishing linking: regenerate fresh QR
                    waQrCode = null;
                    waStatus = 'initializing';
                    waLastError = 'Refreshing QR code...';
                    consecutiveFailures = 0;
                    await clearAuthCredentialsOnly();
                    scheduleReconnect(1500);
                } else if (isLoggedOut && isRegistered) {
                    // Unlinked externally on WhatsApp phone app (401)
                    waQrCode = null;
                    waConnectedPhone = null;
                    waConnectedName = null;
                    waStatus = 'disconnected';
                    waLastError = 'WhatsApp device was logged out from your phone. Click Connect WhatsApp to link again.';
                    consecutiveFailures = 0;
                    await setSessionMeta({ manualDisconnected: true, connectedPhone: null, connectedName: null });
                    await clearAuthCredentialsOnly();
                } else if (!isRegistered && consecutiveFailures >= 5) {
                    // Only reset stale unregistered QR attempts; NEVER wipe a paired session!
                    console.log('[WhatsApp] Refreshing unlinked QR credentials after repeated timeouts...');
                    waQrCode = null;
                    waStatus = 'initializing';
                    waLastError = errMsg;
                    consecutiveFailures = 0;
                    await clearAuthCredentialsOnly();
                    scheduleReconnect(2000);
                } else {
                    // Paired session or transient drop (network, badSession 500, timedOut 408, connectionReplaced 440, etc.):
                    // Preserve DB session 100% and auto-reconnect persistently!
                    consecutiveFailures += 1;
                    waQrCode = null;
                    waStatus = 'reconnecting';
                    waLastError = isReplaced
                        ? 'Session switched during server restart. Restoring connection...'
                        : 'Connection interrupted. Auto-reconnecting your saved WhatsApp session...';
                    await flushAuthSaves();
                    const backoffMs = isReplaced
                        ? 10000
                        : Math.min(3000 * Math.pow(1.4, Math.min(consecutiveFailures - 1, 5)), 20000);
                    scheduleReconnect(Math.round(backoffMs));
                }
            } else if (connection === 'open') {
                const phone = extractPhoneFromJid(sock.user?.id || state.creds?.me?.id);
                const name = sock.user?.name || state.creds?.me?.name || null;
                console.log('[WhatsApp] Successfully Connected!', phone || '');
                isWaConnected = true;
                waQrCode = null;
                waStatus = 'connected';
                waLastError = null;
                waConnectedPhone = phone;
                waConnectedName = name;
                consecutiveFailures = 0;
                await flushAuthSaves();
                await setSessionMeta({
                    manualDisconnected: false,
                    connectedPhone: phone,
                    connectedName: name,
                });
            }
        });

        // Handle incoming messages
        sock.ev.on('messages.upsert', async (m: any) => {
            if (m.type !== 'notify') return;
            for (const msg of m.messages || []) {
                if (!msg.message || msg.key.fromMe) continue;
                const remoteJid: string = msg.key.remoteJid || '';
                if (!remoteJid.endsWith('@s.whatsapp.net')) continue;
                const text =
                    msg.message.conversation ||
                    msg.message.extendedTextMessage?.text ||
                    msg.message.imageMessage?.caption ||
                    msg.message.buttonsResponseMessage?.selectedDisplayText ||
                    msg.message.listResponseMessage?.title ||
                    '';
                if (!text) continue;
                const rawPhone = remoteJid.replace(/@s\.whatsapp\.net$/, '');
                console.log('[WhatsApp] Received msg from', rawPhone, ':', text);
                if (onBaileysIncomingMessage) {
                    onBaileysIncomingMessage({
                        wamid: msg.key.id || undefined,
                        rawPhone,
                        customerName: msg.pushName || '',
                        text,
                    }).catch((err) => console.error('[WhatsApp] Incoming bot handler error:', err));
                }
            }
        });
    } catch (err: any) {
        waStatus = 'reconnecting';
        waLastError = err?.message || 'Reconnecting WhatsApp bot...';
        console.error('[WhatsApp] Initialization error:', err);
        scheduleReconnect(5000);
    } finally {
        isConnecting = false;
    }
}

// Helper function to send messages
export async function sendWhatsAppMessage(phone: string, text: string) {
    // 1. Try Official Cloud API first (Instant Delivery) if configured
    if (process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID) {
        try {
            let formattedPhone = phone.replace(/\D/g, '');
            if (formattedPhone.length === 10) formattedPhone = '91' + formattedPhone;

            const waResponse = await fetch(`https://graph.facebook.com/v17.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    messaging_product: "whatsapp",
                    to: formattedPhone,
                    type: "text",
                    text: { body: text }
                })
            });
            if (waResponse.ok) {
                console.log(`[WhatsApp Cloud] Message sent instantly to ${formattedPhone}`);
                return true;
            }
        } catch (err) {
            console.error('[WhatsApp Cloud] Error:', err);
        }
    }

    // 2. If temporarily reconnecting a saved session, wait briefly (up to 5s) before failing
    if ((!isWaConnected || !waSocket) && (waStatus === 'reconnecting' || waStatus === 'initializing')) {
        for (let i = 0; i < 10; i++) {
            await new Promise(r => setTimeout(r, 500));
            if (isWaConnected && waSocket) break;
        }
    }

    // 3. Fallback to Baileys Bot (Websocket)
    if (!isWaConnected || !waSocket) {
        console.warn('[WhatsApp] Bot is not connected. Cannot send message to', phone);
        return false;
    }

    try {
        let formattedPhone = phone.replace(/\D/g, '');
        if (formattedPhone.length === 10) {
            formattedPhone = '91' + formattedPhone;
        }
        const jid = `${formattedPhone}@s.whatsapp.net`;

        await waSocket.sendMessage(jid, { text });

        console.log(`[WhatsApp Bot] Message sent instantly to ${formattedPhone}`);
        return true;
    } catch (err) {
        console.error(`[WhatsApp Bot] Failed to send message to ${phone}:`, err);
        return false;
    }
}
