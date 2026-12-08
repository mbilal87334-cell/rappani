import crypto from 'crypto';
import {
  WhatsAppBotConfig,
  WhatsAppConversation,
  WhatsAppMessageLog,
  WhatsAppTemplate,
} from './whatsappModels';
import { isWaConnected, sendWhatsAppMessage, waSocket } from './whatsappBot';

export interface CloudApiCredentials {
  accessToken: string;
  phoneNumberId: string;
  wabaId: string;
  verifyToken: string;
  appSecret: string;
  businessPhone: string;
  graphVersion: string;
  publicBaseUrl: string;
}

export interface InteractiveButtonOption {
  id: string;
  title: string; // Meta Cloud API max 20 chars
}

export interface InteractiveListRow {
  id: string;
  title: string; // Meta Cloud API max 24 chars
  description?: string; // Meta Cloud API max 72 chars
}

export interface InteractiveListSection {
  title: string;
  rows: InteractiveListRow[];
}

export interface OutboundSendOptions {
  phone: string;
  shopId?: string;
  preferredChannel?: 'cloud' | 'baileys';
  bypassConsentCheck?: boolean;
  isRetry?: boolean;
  existingLogId?: string;
}

export function getCloudCredentials(): CloudApiCredentials {
  return {
    accessToken: (process.env.WHATSAPP_ACCESS_TOKEN || '').trim(),
    phoneNumberId: (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim(),
    wabaId: (process.env.WHATSAPP_BUSINESS_ACCOUNT_ID || '').trim(),
    verifyToken: (process.env.WHATSAPP_VERIFY_TOKEN || '').trim(),
    appSecret: (process.env.WHATSAPP_APP_SECRET || '').trim(),
    businessPhone: (process.env.WHATSAPP_BUSINESS_PHONE || '').trim(),
    graphVersion: (process.env.WHATSAPP_GRAPH_VERSION || 'v21.0').trim(),
    publicBaseUrl: (
      process.env.PUBLIC_BASE_URL ||
      process.env.RENDER_EXTERNAL_URL ||
      'https://www.rappanistore.com'
    )
      .trim()
      .replace(/\/$/, ''),
  };
}

export function maskSecret(value: string): string {
  if (!value) return '';
  if (value.length <= 8) return '*'.repeat(value.length);
  return `${value.slice(0, 4)}...${value.slice(-4)}`;
}

export function getCloudApiPublicStatus() {
  const creds = getCloudCredentials();
  const configured = Boolean(creds.accessToken && creds.phoneNumberId);
  return {
    configured,
    hasAccessToken: Boolean(creds.accessToken),
    accessTokenMasked: maskSecret(creds.accessToken),
    phoneNumberId: creds.phoneNumberId || '',
    wabaId: creds.wabaId || '',
    verifyTokenConfigured: Boolean(creds.verifyToken),
    verifyTokenMasked: maskSecret(creds.verifyToken),
    appSecretConfigured: Boolean(creds.appSecret),
    businessPhone: creds.businessPhone || '',
    graphVersion: creds.graphVersion,
    webhookPath: '/api/whatsapp-webhook',
    webhookUrl: `${creds.publicBaseUrl}/api/whatsapp-webhook`,
  };
}

export function formatWhatsAppPhone(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function normalizeMobile10(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length >= 10) return digits.slice(-10);
  return digits;
}

export function verifyMetaWebhookSignature(
  rawBody: Buffer | string | undefined,
  signatureHeader: string | undefined
): { valid: boolean; enforced: boolean; reason?: string } {
  const { appSecret } = getCloudCredentials();
  if (!appSecret) {
    return {
      valid: true,
      enforced: false,
      reason: 'WHATSAPP_APP_SECRET not configured; HMAC signature check skipped',
    };
  }
  if (!rawBody) {
    return { valid: false, enforced: true, reason: 'Missing raw request body' };
  }
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) {
    return { valid: false, enforced: true, reason: 'Missing or malformed x-hub-signature-256 header' };
  }
  const expected = `sha256=${crypto
    .createHmac('sha256', appSecret)
    .update(rawBody)
    .digest('hex')}`;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(signatureHeader.trim(), 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, enforced: true, reason: 'Signature mismatch' };
  }
  return { valid: true, enforced: true };
}

export async function verifyCloudConnection(): Promise<{
  connected: boolean;
  configured: boolean;
  verifiedName?: string;
  displayPhoneNumber?: string;
  qualityRating?: string;
  wabaVerified?: boolean;
  error?: string;
}> {
  const creds = getCloudCredentials();
  if (!creds.accessToken || !creds.phoneNumberId) {
    return {
      connected: false,
      configured: false,
      error:
        'Missing WHATSAPP_ACCESS_TOKEN or WHATSAPP_PHONE_NUMBER_ID environment variables on server.',
    };
  }

  try {
    const phoneUrl = `https://graph.facebook.com/${creds.graphVersion}/${encodeURIComponent(
      creds.phoneNumberId
    )}?fields=display_phone_number,verified_name,quality_rating`;
    const res = await fetch(phoneUrl, {
      headers: { Authorization: `Bearer ${creds.accessToken}` },
    });
    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        connected: false,
        configured: true,
        error: data?.error?.message || `Meta Graph API HTTP ${res.status}`,
      };
    }

    let wabaVerified = false;
    if (creds.wabaId) {
      try {
        const wabaRes = await fetch(
          `https://graph.facebook.com/${creds.graphVersion}/${encodeURIComponent(
            creds.wabaId
          )}?fields=id,name`,
          { headers: { Authorization: `Bearer ${creds.accessToken}` } }
        );
        wabaVerified = wabaRes.ok;
      } catch {
        wabaVerified = false;
      }
    }

    return {
      connected: true,
      configured: true,
      verifiedName: data.verified_name || undefined,
      displayPhoneNumber: data.display_phone_number || undefined,
      qualityRating: data.quality_rating || undefined,
      wabaVerified,
    };
  } catch (err: any) {
    return {
      connected: false,
      configured: true,
      error: err?.message || 'Failed to contact Meta Graph API',
    };
  }
}

export function resolvePublicImageUrl(url?: string): string | null {
  if (!url) return null;
  const trimmed = String(url).trim();
  if (!trimmed || trimmed.startsWith('data:')) return null;
  if (trimmed.startsWith('https://')) return trimmed;
  if (trimmed.startsWith('http://')) {
    // Cloud API requires publicly fetchable URL; allow http only if localhost won't work anyway
    return trimmed;
  }
  if (trimmed.startsWith('/')) {
    const { publicBaseUrl } = getCloudCredentials();
    return `${publicBaseUrl}${trimmed}`;
  }
  return null;
}

function truncateText(str: string, max: number): string {
  const clean = String(str || '').trim();
  if (clean.length <= max) return clean;
  return clean.slice(0, Math.max(1, max - 1)) + '…';
}

async function postToMetaCloud(payload: Record<string, any>): Promise<{
  ok: boolean;
  wamid?: string;
  error?: string;
  raw?: any;
}> {
  const creds = getCloudCredentials();
  if (!creds.accessToken || !creds.phoneNumberId) {
    return { ok: false, error: 'Meta Cloud API credentials not configured' };
  }

  try {
    const url = `https://graph.facebook.com/${creds.graphVersion}/${encodeURIComponent(
      creds.phoneNumberId
    )}/messages`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${creds.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        ...payload,
      }),
    });
    const data: any = await response.json().catch(() => ({}));
    if (!response.ok) {
      return {
        ok: false,
        error: data?.error?.message || `Meta API HTTP ${response.status}`,
        raw: data,
      };
    }
    const wamid = data?.messages?.[0]?.id || undefined;
    return { ok: true, wamid, raw: data };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Network error sending Cloud API message' };
  }
}

async function canSendToRecipient(phone: string, bypassConsentCheck?: boolean): Promise<boolean> {
  if (bypassConsentCheck) return true;
  const config = await WhatsAppBotConfig.findOne({ key: 'global' }).lean().catch(() => null);
  if (config && config.consentRequired === false) return true;
  const normalized = formatWhatsAppPhone(phone);
  const conv = await WhatsAppConversation.findOne({ phone: normalized }).lean().catch(() => null);
  if (!conv) return true; // transactional notification before conversation exists is allowed
  return conv.consentOptIn !== false;
}

async function dispatchOutbound(
  opts: OutboundSendOptions & {
    messageType: string;
    cloudPayload?: Record<string, any>;
    fallbackText: string;
    imageUrl?: string | null;
    templateName?: string;
  }
): Promise<{ success: boolean; channel?: string; wamid?: string; error?: string; logId?: string }> {
  const to = formatWhatsAppPhone(opts.phone);
  if (!to) {
    return { success: false, error: 'Invalid destination phone number' };
  }

  const allowed = await canSendToRecipient(to, opts.bypassConsentCheck);
  if (!allowed) {
    return { success: false, error: 'Customer opted out of WhatsApp messages (STOP)' };
  }

  const config: any = await WhatsAppBotConfig.findOne({ key: 'global' }).lean().catch(() => null);
  const cloudCreds = getCloudCredentials();
  const cloudReady =
    Boolean(cloudCreds.accessToken && cloudCreds.phoneNumberId) &&
    config?.cloudApiEnabled !== false;
  const baileysReady = isWaConnected && Boolean(waSocket) && config?.baileysFallbackEnabled !== false;

  const preferBaileys =
    opts.preferredChannel === 'baileys' && baileysReady;

  let resultOk = false;
  let usedChannel: 'cloud' | 'baileys' = 'cloud';
  let wamid: string | undefined;
  let errMsg = '';

  if (cloudReady && !preferBaileys && opts.cloudPayload) {
    usedChannel = 'cloud';
    const cloudRes = await postToMetaCloud({ to, ...opts.cloudPayload });
    if (cloudRes.ok) {
      resultOk = true;
      wamid = cloudRes.wamid;
    } else {
      errMsg = cloudRes.error || 'Meta Cloud API error';
    }
  }

  // Baileys fallback (used if Cloud not configured, preferredChannel === 'baileys', or Cloud delivery failed & Baileys connected)
  if (!resultOk && baileysReady) {
    usedChannel = 'baileys';
    try {
      const sent = await sendWhatsAppViaBaileysOnly(to, opts.fallbackText, opts.imageUrl);
      if (sent) {
        resultOk = true;
        errMsg = '';
      } else if (!errMsg) {
        errMsg = 'Baileys socket failed to deliver message';
      }
    } catch (bErr: any) {
      errMsg = errMsg || bErr?.message || 'Baileys delivery error';
    }
  }

  if (!resultOk && !cloudReady && !baileysReady && !errMsg) {
    errMsg = 'Neither Meta Cloud API nor Baileys WhatsApp session is active';
  }

  const retryPayload = !resultOk
    ? {
        messageType: opts.messageType,
        cloudPayload: opts.cloudPayload,
        fallbackText: opts.fallbackText,
        imageUrl: opts.imageUrl,
        templateName: opts.templateName,
        shopId: opts.shopId || '',
      }
    : null;

  try {
    if (opts.existingLogId) {
      const existing: any = await WhatsAppMessageLog.findById(opts.existingLogId);
      if (existing) {
        const nextRetries = (existing.retries || 0) + 1;
        const backoffMs = Math.min(60_000 * Math.pow(3, nextRetries - 1), 900_000);
        existing.status = resultOk ? 'sent' : 'failed';
        existing.channel = usedChannel;
        existing.wamid = wamid || existing.wamid;
        existing.error = resultOk ? '' : errMsg;
        existing.retries = nextRetries;
        existing.nextRetryAt = resultOk ? null : new Date(Date.now() + backoffMs);
        await existing.save();
        return {
          success: resultOk,
          channel: usedChannel,
          wamid,
          error: errMsg || undefined,
          logId: String(existing._id),
        };
      }
    }

    const logDoc = await WhatsAppMessageLog.create({
      wamid,
      direction: 'out',
      phone: to,
      shopId: opts.shopId || '',
      channel: usedChannel,
      messageType: opts.messageType,
      body: opts.fallbackText.slice(0, 4000),
      templateName: opts.templateName || '',
      status: resultOk ? 'sent' : 'failed',
      retries: 0,
      maxRetries: 3,
      nextRetryAt: resultOk ? null : new Date(Date.now() + 60_000),
      retryPayload,
      error: resultOk ? '' : errMsg,
    });

    return {
      success: resultOk,
      channel: usedChannel,
      wamid,
      error: errMsg || undefined,
      logId: String(logDoc._id),
    };
  } catch (logErr) {
    console.error('[WhatsAppCloud] Failed to persist message log:', logErr);
    return { success: resultOk, channel: usedChannel, wamid, error: errMsg || undefined };
  }
}

async function sendWhatsAppViaBaileysOnly(
  formattedPhone: string,
  text: string,
  imageUrl?: string | null
): Promise<boolean> {
  if (!isWaConnected || !waSocket) return false;
  try {
    const jid = `${formattedPhone}@s.whatsapp.net`;
    if (imageUrl && imageUrl.startsWith('http')) {
      try {
        await waSocket.sendMessage(jid, {
          image: { url: imageUrl },
          caption: text,
        });
        return true;
      } catch {
        // fallback to text if image fetch fails
      }
    }
    await waSocket.sendMessage(jid, { text });
    return true;
  } catch (err) {
    // Also allow sendWhatsAppMessage reconnect wait behavior
    if (!(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID)) {
      return sendWhatsAppMessage(formattedPhone, text);
    }
    console.error('[BaileysOnly] Failed:', err);
    return false;
  }
}

export async function sendCloudText(
  phone: string,
  text: string,
  opts: Partial<OutboundSendOptions> = {}
) {
  return dispatchOutbound({
    phone,
    shopId: opts.shopId,
    preferredChannel: opts.preferredChannel,
    bypassConsentCheck: opts.bypassConsentCheck,
    messageType: 'text',
    fallbackText: text,
    cloudPayload: {
      type: 'text',
      text: { preview_url: false, body: text.slice(0, 4096) },
    },
  });
}

export async function sendCloudImage(
  phone: string,
  imageUrlRaw: string | undefined,
  caption: string,
  opts: Partial<OutboundSendOptions> = {}
) {
  const imageUrl = resolvePublicImageUrl(imageUrlRaw);
  if (!imageUrl) {
    return sendCloudText(phone, caption, opts);
  }
  return dispatchOutbound({
    phone,
    shopId: opts.shopId,
    preferredChannel: opts.preferredChannel,
    bypassConsentCheck: opts.bypassConsentCheck,
    messageType: 'image',
    imageUrl,
    fallbackText: caption,
    cloudPayload: {
      type: 'image',
      image: {
        link: imageUrl,
        caption: caption.slice(0, 1024),
      },
    },
  });
}

export async function sendInteractiveButtons(
  phone: string,
  bodyText: string,
  buttons: InteractiveButtonOption[],
  opts: Partial<OutboundSendOptions> & { header?: string; footer?: string } = {}
) {
  const capped = buttons.slice(0, 3);
  const textFallbackLines = [
    opts.header ? `*${opts.header}*` : '',
    bodyText,
    '',
    ...capped.map((b, idx) => `${idx + 1}. ${b.title}`),
    opts.footer ? `\n_${opts.footer}_` : '',
  ].filter((x) => x !== '');

  const interactiveObj: any = {
    type: 'button',
    body: { text: truncateText(bodyText, 1024) },
    action: {
      buttons: capped.map((b) => ({
        type: 'reply',
        reply: {
          id: truncateText(b.id, 256),
          title: truncateText(b.title, 20),
        },
      })),
    },
  };
  if (opts.header) {
    interactiveObj.header = { type: 'text', text: truncateText(opts.header, 60) };
  }
  if (opts.footer) {
    interactiveObj.footer = { text: truncateText(opts.footer, 60) };
  }

  return dispatchOutbound({
    phone,
    shopId: opts.shopId,
    preferredChannel: opts.preferredChannel,
    bypassConsentCheck: opts.bypassConsentCheck,
    messageType: 'interactive',
    fallbackText: textFallbackLines.join('\n'),
    cloudPayload: {
      type: 'interactive',
      interactive: interactiveObj,
    },
  });
}

export async function sendInteractiveList(
  phone: string,
  bodyText: string,
  buttonLabel: string,
  sections: InteractiveListSection[],
  opts: Partial<OutboundSendOptions> & { header?: string; footer?: string } = {}
) {
  // Meta Cloud API limits total rows across all sections to 10
  let remainingRows = 10;
  const sanitizedSections: InteractiveListSection[] = [];
  for (const sec of sections) {
    if (remainingRows <= 0) break;
    const rows = sec.rows.slice(0, remainingRows).map((r) => ({
      id: truncateText(r.id, 200),
      title: truncateText(r.title, 24),
      ...(r.description ? { description: truncateText(r.description, 72) } : {}),
    }));
    remainingRows -= rows.length;
    if (rows.length > 0) {
      sanitizedSections.push({
        title: truncateText(sec.title || 'Options', 24),
        rows,
      });
    }
  }

  let rowNumber = 1;
  const fallbackRows: string[] = [];
  for (const sec of sanitizedSections) {
    fallbackRows.push(`\n*${sec.title}*`);
    for (const row of sec.rows) {
      fallbackRows.push(
        `${rowNumber++}. *${row.title}*${row.description ? ` — ${row.description}` : ''}`
      );
    }
  }

  const fallbackText = [
    opts.header ? `*${opts.header}*` : '',
    bodyText,
    ...fallbackRows,
    opts.footer ? `\n_${opts.footer}_` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const interactiveObj: any = {
    type: 'list',
    body: { text: truncateText(bodyText, 1024) },
    action: {
      button: truncateText(buttonLabel || 'Select Option', 20),
      sections: sanitizedSections,
    },
  };
  if (opts.header) {
    interactiveObj.header = { type: 'text', text: truncateText(opts.header, 60) };
  }
  if (opts.footer) {
    interactiveObj.footer = { text: truncateText(opts.footer, 60) };
  }

  return dispatchOutbound({
    phone,
    shopId: opts.shopId,
    preferredChannel: opts.preferredChannel,
    bypassConsentCheck: opts.bypassConsentCheck,
    messageType: 'interactive',
    fallbackText,
    cloudPayload: {
      type: 'interactive',
      interactive: interactiveObj,
    },
  });
}

function renderTemplateBody(body: string, params: string[]): string {
  return body.replace(/\{\{(\d+)\}\}/g, (_m, idxStr) => {
    const idx = Number(idxStr) - 1;
    return params[idx] !== undefined ? String(params[idx]) : '';
  });
}

export async function sendWhatsAppTemplateOrText(
  phone: string,
  templateName: string,
  params: string[],
  opts: Partial<OutboundSendOptions> = {}
) {
  const tpl: any = await WhatsAppTemplate.findOne({ name: templateName }).lean().catch(() => null);
  const creds = getCloudCredentials();
  const renderedText = tpl
    ? `${tpl.header ? `*${tpl.header}*\n\n` : ''}${renderTemplateBody(tpl.body, params)}${
        tpl.footer ? `\n\n_${tpl.footer}_` : ''
      }`
    : renderTemplateBody(params.join(' • '), params);

  // Only send official Meta `type: "template"` payload when Cloud API is active AND template is marked APPROVED in Meta
  if (
    creds.accessToken &&
    creds.phoneNumberId &&
    tpl &&
    tpl.isActive !== false &&
    tpl.metaStatus === 'APPROVED'
  ) {
    const cloudPayload = {
      type: 'template',
      template: {
        name: tpl.name,
        language: { code: tpl.language === 'ta' ? 'ta' : 'en' },
        components:
          params.length > 0
            ? [
                {
                  type: 'body',
                  parameters: params.map((p) => ({ type: 'text', text: String(p) })),
                },
              ]
            : [],
      },
    };
    return dispatchOutbound({
      phone,
      shopId: opts.shopId,
      preferredChannel: opts.preferredChannel,
      bypassConsentCheck: opts.bypassConsentCheck,
      messageType: 'template',
      templateName,
      fallbackText: renderedText,
      cloudPayload,
    });
  }

  return sendCloudText(phone, renderedText, {
    ...opts,
  });
}

export async function handleCloudStatusUpdate(statusObj: any): Promise<void> {
  try {
    const wamid = statusObj?.id;
    const status = String(statusObj?.status || '').toLowerCase();
    if (!wamid || !status) return;
    const mapped = ['sent', 'delivered', 'read', 'failed'].includes(status)
      ? status
      : null;
    if (!mapped) return;

    const errMsg =
      mapped === 'failed'
        ? statusObj?.errors?.map((e: any) => `${e.code || ''}: ${e.title || e.message || ''}`).join('; ') ||
          'Meta Cloud delivery failed'
        : '';

    const update: any = { status: mapped };
    if (errMsg) update.error = errMsg;

    await WhatsAppMessageLog.updateOne({ wamid }, { $set: update });
  } catch (err) {
    console.error('[WhatsAppCloud] Status webhook update failed:', err);
  }
}

export async function retryMessageLogById(logId: string) {
  const doc: any = await WhatsAppMessageLog.findById(logId);
  if (!doc) return { success: false, error: 'Message log not found' };
  const payload = doc.retryPayload || {
    messageType: doc.messageType || 'text',
    fallbackText: doc.body,
    cloudPayload: {
      type: 'text',
      text: { preview_url: false, body: doc.body },
    },
  };
  return dispatchOutbound({
    phone: doc.phone,
    shopId: doc.shopId || payload.shopId || '',
    bypassConsentCheck: true,
    isRetry: true,
    existingLogId: String(doc._id),
    messageType: payload.messageType || 'text',
    cloudPayload: payload.cloudPayload,
    fallbackText: payload.fallbackText || doc.body,
    imageUrl: payload.imageUrl || null,
    templateName: payload.templateName || doc.templateName,
  });
}

export async function processFailedMessageRetries(): Promise<number> {
  try {
    const candidates: any[] = await WhatsAppMessageLog.find({
      status: 'failed',
      direction: 'out',
      $expr: { $lt: ['$retries', '$maxRetries'] },
      $or: [{ nextRetryAt: null }, { nextRetryAt: { $lte: new Date() } }],
    })
      .sort({ createdAt: 1 })
      .limit(10)
      .lean();

    let retried = 0;
    for (const log of candidates) {
      await retryMessageLogById(String(log._id));
      retried++;
    }
    return retried;
  } catch (err) {
    console.error('[WhatsAppCloud] Retry queue worker error:', err);
    return 0;
  }
}
