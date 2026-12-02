import makeWASocket, { DisconnectReason, initAuthCreds, BufferJSON, proto, fetchLatestBaileysVersion, fetchLatestWaWebVersion, Browsers } from '@whiskeysockets/baileys';
import mongoose from 'mongoose';
import { Boom } from '@hapi/boom';
import QRCode from 'qrcode';
import pino from 'pino';

// State management for QR and connection
export let waSocket: any = null;
export let waQrCode: string | null = null;
export let isWaConnected = false;
export let waStatus: 'initializing' | 'qr_ready' | 'connected' | 'reconnecting' | 'error' = 'initializing';
export let waLastError: string | null = null;

let isConnecting = false;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let consecutiveFailures = 0;

// Create the logger
const logger = pino({ level: 'silent' });


const useMongoDBAuthState = async () => {
    const WhatsAppAuth = mongoose.model('WhatsAppAuth');

    const writeData = async (data: any, id: string) => {
        const serialized = JSON.stringify(data, BufferJSON.replacer);
        await WhatsAppAuth.findByIdAndUpdate(id, { data: serialized }, { upsert: true });
    };

    const readData = async (id: string) => {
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
        await WhatsAppAuth.findByIdAndDelete(id);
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
                get: async (type, ids) => {
                    const data = {};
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
                set: async (data) => {
                    const tasks = [];
                    for (const category in data) {
                        for (const id in data[category]) {
                            const value = data[category][id];
                            const key = `${category}-${id}`;
                            tasks.push(value ? writeData(value, key) : removeData(key));
                        }
                    }
                    await Promise.all(tasks);
                }
            }
        },
        saveCreds: () => writeData(creds, 'creds')
    };
};

function scheduleReconnect(delayMs = 5000) {
    if (reconnectTimer) {
        clearTimeout(reconnectTimer);
    }
    reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        connectToWhatsApp().catch(err => console.error('[WhatsApp] Reconnect error:', err));
    }, delayMs);
}

function closeExistingSocket() {
    if (waSocket) {
        try {
            waSocket.ev?.removeAllListeners?.('creds.update');
            waSocket.ev?.removeAllListeners?.('connection.update');
            waSocket.ev?.removeAllListeners?.('messages.upsert');
            waSocket.end?.(undefined);
        } catch (err) {
            // Ignore cleanup errors
        }
        waSocket = null;
    }
}

export async function resetWhatsAppSession() {
    if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
    }
    closeExistingSocket();
    isConnecting = false;
    isWaConnected = false;
    waQrCode = null;
    waStatus = 'initializing';
    waLastError = null;
    consecutiveFailures = 0;
    try {
        await mongoose.model('WhatsAppAuth').deleteMany({});
        console.log('[WhatsApp] Cleared saved auth session for fresh QR.');
    } catch (err) {
        console.error('[WhatsApp] Failed to clear auth session:', err);
    }
    await connectToWhatsApp();
}

export async function connectToWhatsApp() {
    if (isConnecting) return;
    isConnecting = true;
    waStatus = 'initializing';

    try {
        closeExistingSocket();
        const { state, saveCreds } = await useMongoDBAuthState();

        let version: [number, number, number] | undefined;
        try {
            const latest = await fetchLatestBaileysVersion();
            version = latest.version;
            console.log('[WhatsApp] Using WA Web version:', version, 'isLatest:', latest.isLatest);
        } catch (err) {
            try {
                const fallback = await fetchLatestWaWebVersion({});
                version = fallback.version;
                console.log('[WhatsApp] Using fallback WA Web version:', version);
            } catch (fallbackErr) {
                console.warn('[WhatsApp] Could not fetch latest WA Web version, using Baileys default');
            }
        }

        const sock = makeWASocket({
            ...(version ? { version } : {}),
            auth: state,
            printQRInTerminal: false,
            logger,
            browser: Browsers.macOS('Chrome')
        });
        waSocket = sock;

        sock.ev.on('creds.update', saveCreds);

        sock.ev.on('connection.update', async (update: any) => {
            if (waSocket !== sock) return;
            const { connection, lastDisconnect, qr } = update;

            if (qr) {
                try {
                    waQrCode = await QRCode.toDataURL(qr);
                    isWaConnected = false;
                    waStatus = 'qr_ready';
                    waLastError = null;
                    consecutiveFailures = 0;
                    console.log('[WhatsApp] Generated new QR Code for Admin Panel');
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
                const isLoggedOutOrBad =
                    statusCode === DisconnectReason.loggedOut ||
                    statusCode === DisconnectReason.badSession;

                console.log('[WhatsApp] Connection closed due to', lastDisconnect?.error, ', statusCode:', statusCode);

                if (isLoggedOutOrBad || consecutiveFailures >= 3) {
                    console.log('[WhatsApp] Clearing stale auth and generating a fresh QR code...');
                    waQrCode = null;
                    waStatus = 'initializing';
                    waLastError = isLoggedOutOrBad ? 'Session expired. Generating new QR...' : errMsg;
                    consecutiveFailures = 0;
                    try {
                        await mongoose.model('WhatsAppAuth').deleteMany({});
                    } catch (e) {
                        console.error('[WhatsApp] Auth cleanup error:', e);
                    }
                    scheduleReconnect(2000);
                } else {
                    consecutiveFailures += 1;
                    waStatus = 'reconnecting';
                    waLastError = errMsg;
                    scheduleReconnect(5000);
                }
            } else if (connection === 'open') {
                console.log('[WhatsApp] Successfully Connected!');
                isWaConnected = true;
                waQrCode = null;
                waStatus = 'connected';
                waLastError = null;
                consecutiveFailures = 0;
            }
        });

        // Handle incoming messages (auto-reply can go here)
        sock.ev.on('messages.upsert', async (m: any) => {
            if (m.type !== 'notify') return;
            const msg = m.messages[0];
            if (!msg.message || msg.key.fromMe) return;

            console.log('[WhatsApp] Received msg from', msg.key.remoteJid, ':', msg.message.conversation || msg.message.extendedTextMessage?.text);
        });
    } catch (err: any) {
        waStatus = 'error';
        waLastError = err?.message || 'Failed to initialize WhatsApp bot';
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

    // 2. Fallback to Baileys Bot (Websocket)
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
        
        // Removed the extremely slow `waSocket.onWhatsApp(jid)` existence check to make it instant.
        await waSocket.sendMessage(jid, { text });
        
        console.log(`[WhatsApp Bot] Message sent instantly to ${formattedPhone}`);
        return true;
    } catch (err) {
        console.error(`[WhatsApp Bot] Failed to send message to ${phone}:`, err);
        return false;
    }
}
