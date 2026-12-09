import crypto from 'crypto';
import { DeliveryApiLog } from './deliveryModels';

export interface ProviderBookingRequest {
  orderId: string;
  taskId: string;
  shopId: string;
  pickup: {
    name: string;
    phone: string;
    address: string;
    lat: number;
    lng: number;
  };
  drop: {
    name: string;
    phone: string;
    address: string;
    pincode?: string;
    lat: number;
    lng: number;
  };
  isCod: boolean;
  codAmount: number;
  environment: 'sandbox' | 'production';
  timeoutMs: number;
}

export interface ProviderResult {
  ok: boolean;
  provider: string;
  isDemo?: boolean;
  unconfigured?: boolean;
  codUnsupported?: boolean;
  externalOrderId?: string;
  trackingUrl?: string;
  status?: string;
  driverName?: string;
  driverPhone?: string;
  vehicleNumber?: string;
  etaText?: string;
  fareEstimate?: number;
  error?: string;
}

export interface ExternalDeliveryAdapter {
  readonly key: string;
  readonly displayName: string;
  isConfigured(environment: 'sandbox' | 'production'): boolean;
  supportsCod(): boolean;
  testConnection(environment: 'sandbox' | 'production'): Promise<{
    connected: boolean;
    configured: boolean;
    environment: string;
    message: string;
  }>;
  createBooking(req: ProviderBookingRequest): Promise<ProviderResult>;
  cancelBooking(externalOrderId: string, environment: 'sandbox' | 'production'): Promise<ProviderResult>;
}

function maskSensitiveData(obj: any): any {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(maskSensitiveData);
  const out: any = {};
  for (const [k, v] of Object.entries(obj)) {
    const lower = k.toLowerCase();
    if (
      lower.includes('key') ||
      lower.includes('token') ||
      lower.includes('secret') ||
      lower.includes('authorization') ||
      lower.includes('password')
    ) {
      out[k] = '***MASKED***';
    } else if (lower.includes('phone') || lower.includes('mobile') || lower.includes('contact')) {
      const s = String(v || '');
      out[k] = s.length > 4 ? `******${s.slice(-4)}` : '****';
    } else if (typeof v === 'object') {
      out[k] = maskSensitiveData(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

async function logProviderCall(entry: {
  orderId?: string;
  provider: string;
  endpoint: string;
  method: string;
  environment: string;
  requestPayload?: any;
  responsePayload?: any;
  httpStatus?: number;
  success: boolean;
  error?: string;
  durationMs: number;
}) {
  try {
    await DeliveryApiLog.create({
      id: `LOG_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      orderId: entry.orderId || '',
      provider: entry.provider,
      endpoint: entry.endpoint,
      method: entry.method,
      environment: entry.environment,
      requestMasked: maskSensitiveData(entry.requestPayload),
      responseMasked: maskSensitiveData(entry.responsePayload),
      httpStatus: entry.httpStatus || 0,
      success: entry.success,
      error: entry.error || '',
      durationMs: entry.durationMs,
    });
  } catch (err) {
    console.error('[DeliveryProviderLog] Failed to save API log:', err);
  }
}

function getPorterConfig(env: 'sandbox' | 'production') {
  const apiKey = (
    env === 'production'
      ? process.env.PORTER_PROD_API_KEY || process.env.PORTER_API_KEY || ''
      : process.env.PORTER_SANDBOX_API_KEY || process.env.PORTER_API_KEY || ''
  ).trim();
  const baseUrl = (
    process.env.PORTER_BASE_URL ||
    (env === 'production' ? 'https://pfe-apigw.porter.in' : 'https://pfe-apigw-uat.porter.in')
  )
    .trim()
    .replace(/\/$/, '');
  return { apiKey, baseUrl };
}

export const porterAdapter: ExternalDeliveryAdapter = {
  key: 'porter',
  displayName: 'Porter Delivery API',

  isConfigured(environment) {
    return Boolean(getPorterConfig(environment).apiKey);
  },

  supportsCod() {
    // External parcel APIs are prepaid unless explicit COD agreement & flag is set
    return process.env.PORTER_ALLOW_COD === 'true';
  },

  async testConnection(environment) {
    const { apiKey, baseUrl } = getPorterConfig(environment);
    if (!apiKey) {
      return {
        connected: false,
        configured: false,
        environment,
        message: 'Missing PORTER_API_KEY environment variable on backend server.',
      };
    }

    const endpoint = `${baseUrl}/v1/get_quote`;
    const started = Date.now();
    try {
      const probePayload = {
        pickup_details: { lat: 8.7012, lng: 77.711 },
        drop_details: { lat: 8.7139, lng: 77.7567 },
        customer: { name: 'Health Check', mobile: { country_code: '+91', number: '9000000000' } },
      };
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'x-api-key': apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(probePayload),
        signal: controller.signal,
      });
      clearTimeout(timer);
      const data: any = await res.json().catch(() => ({}));
      const ok = res.ok;
      await logProviderCall({
        provider: 'porter',
        endpoint,
        method: 'POST',
        environment,
        requestPayload: probePayload,
        responsePayload: data,
        httpStatus: res.status,
        success: ok,
        error: ok ? '' : data?.message || `HTTP ${res.status}`,
        durationMs: Date.now() - started,
      });
      return {
        connected: ok,
        configured: true,
        environment,
        message: ok
          ? `Connected to Porter (${environment})`
          : data?.message || `Porter returned HTTP ${res.status}`,
      };
    } catch (err: any) {
      await logProviderCall({
        provider: 'porter',
        endpoint,
        method: 'POST',
        environment,
        success: false,
        error: err?.message || 'Connection failed',
        durationMs: Date.now() - started,
      });
      return {
        connected: false,
        configured: true,
        environment,
        message: err?.message || 'Failed to connect to Porter API',
      };
    }
  },

  async createBooking(req) {
    const { apiKey, baseUrl } = getPorterConfig(req.environment);
    if (!apiKey) {
      return {
        ok: false,
        provider: 'porter',
        unconfigured: true,
        error: 'PORTER_API_KEY is not configured on backend server.',
      };
    }
    if (req.isCod && !this.supportsCod()) {
      return {
        ok: false,
        provider: 'porter',
        codUnsupported: true,
        error: 'Porter COD collection is disabled until PORTER_ALLOW_COD is verified.',
      };
    }

    const endpoint = `${baseUrl}/v1/orders/create`;
    const started = Date.now();
    const payload = {
      request_id: req.taskId,
      pickup_details: {
        address: {
          apartment_address: req.pickup.name,
          street_address1: req.pickup.address,
          city: 'Tirunelveli',
          state: 'Tamil Nadu',
          country: 'India',
          lat: req.pickup.lat,
          lng: req.pickup.lng,
          contact_details: {
            name: req.pickup.name,
            phone_number: `+91${String(req.pickup.phone || '').replace(/\D/g, '').slice(-10) || '9000000000'}`,
          },
        },
      },
      drop_details: {
        address: {
          apartment_address: req.drop.name,
          street_address1: req.drop.address,
          city: 'Tirunelveli',
          state: 'Tamil Nadu',
          pincode: req.drop.pincode || '627001',
          country: 'India',
          lat: req.drop.lat,
          lng: req.drop.lng,
          contact_details: {
            name: req.drop.name,
            phone_number: `+91${String(req.drop.phone || '').replace(/\D/g, '').slice(-10)}`,
          },
        },
      },
    };

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), Math.min(req.timeoutMs || 15000, 30000));
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'x-api-key': apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      clearTimeout(timer);
      const data: any = await res.json().catch(() => ({}));
      const ok = res.ok && Boolean(data?.order_id);

      await logProviderCall({
        orderId: req.orderId,
        provider: 'porter',
        endpoint,
        method: 'POST',
        environment: req.environment,
        requestPayload: payload,
        responsePayload: data,
        httpStatus: res.status,
        success: ok,
        error: ok ? '' : data?.message || `Porter HTTP ${res.status}`,
        durationMs: Date.now() - started,
      });

      if (!ok) {
        return {
          ok: false,
          provider: 'porter',
          error: data?.message || `Porter booking failed (HTTP ${res.status})`,
        };
      }

      return {
        ok: true,
        provider: 'porter',
        externalOrderId: data.order_id,
        trackingUrl: data.tracking_url || '',
        status: 'Rider Assigned',
        fareEstimate: Number(data?.estimated_fare_details?.minor_amount || 0) / 100 || 0,
        etaText: data?.estimated_pickup_time ? 'Pickup scheduled' : '',
      };
    } catch (err: any) {
      await logProviderCall({
        orderId: req.orderId,
        provider: 'porter',
        endpoint,
        method: 'POST',
        environment: req.environment,
        requestPayload: payload,
        success: false,
        error: err?.message || 'Porter booking timeout/error',
        durationMs: Date.now() - started,
      });
      return { ok: false, provider: 'porter', error: err?.message || 'Porter API unreachable' };
    }
  },

  async cancelBooking(externalOrderId, environment) {
    const { apiKey, baseUrl } = getPorterConfig(environment);
    if (!apiKey) {
      return { ok: false, provider: 'porter', unconfigured: true, error: 'PORTER_API_KEY not set' };
    }
    const endpoint = `${baseUrl}/v1/orders/${encodeURIComponent(externalOrderId)}/cancel`;
    const started = Date.now();
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'x-api-key': apiKey, 'Content-Type': 'application/json' },
      });
      const data: any = await res.json().catch(() => ({}));
      await logProviderCall({
        provider: 'porter',
        endpoint,
        method: 'POST',
        environment,
        responsePayload: data,
        httpStatus: res.status,
        success: res.ok,
        error: res.ok ? '' : data?.message || `HTTP ${res.status}`,
        durationMs: Date.now() - started,
      });
      return { ok: res.ok, provider: 'porter', error: res.ok ? undefined : data?.message };
    } catch (err: any) {
      return { ok: false, provider: 'porter', error: err?.message };
    }
  },
};

function getRapidoConfig(env: 'sandbox' | 'production') {
  const apiKey = (process.env.RAPIDO_API_KEY || '').trim();
  const clientId = (process.env.RAPIDO_CLIENT_ID || '').trim();
  const baseUrl = (
    process.env.RAPIDO_BASE_URL ||
    (env === 'production' ? 'https://api.rapido.bike' : 'https://sandbox-api.rapido.bike')
  )
    .trim()
    .replace(/\/$/, '');
  return { apiKey, clientId, baseUrl };
}

export const rapidoAdapter: ExternalDeliveryAdapter = {
  key: 'rapido',
  displayName: 'Rapido Business API',

  isConfigured(environment) {
    return Boolean(getRapidoConfig(environment).apiKey);
  },

  supportsCod() {
    return process.env.RAPIDO_ALLOW_COD === 'true';
  },

  async testConnection(environment) {
    const { apiKey, baseUrl } = getRapidoConfig(environment);
    if (!apiKey) {
      return {
        connected: false,
        configured: false,
        environment,
        message: 'Rapido Business API requires official approved credentials (RAPIDO_API_KEY not configured).',
      };
    }
    const endpoint = `${baseUrl}/v1/delivery/health`;
    const started = Date.now();
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(endpoint, {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: controller.signal,
      });
      clearTimeout(timer);
      const data: any = await res.json().catch(() => ({}));
      await logProviderCall({
        provider: 'rapido',
        endpoint,
        method: 'GET',
        environment,
        responsePayload: data,
        httpStatus: res.status,
        success: res.ok,
        error: res.ok ? '' : `HTTP ${res.status}`,
        durationMs: Date.now() - started,
      });
      return {
        connected: res.ok,
        configured: true,
        environment,
        message: res.ok ? `Connected to Rapido Business (${environment})` : `HTTP ${res.status}`,
      };
    } catch (err: any) {
      await logProviderCall({
        provider: 'rapido',
        endpoint,
        method: 'GET',
        environment,
        success: false,
        error: err?.message,
        durationMs: Date.now() - started,
      });
      return {
        connected: false,
        configured: true,
        environment,
        message: err?.message || 'Failed to reach Rapido API',
      };
    }
  },

  async createBooking(req) {
    const { apiKey, clientId, baseUrl } = getRapidoConfig(req.environment);
    if (!apiKey) {
      return {
        ok: false,
        provider: 'rapido',
        unconfigured: true,
        error: 'Official Rapido Business API credentials (RAPIDO_API_KEY) are not configured.',
      };
    }
    if (req.isCod && !this.supportsCod()) {
      return {
        ok: false,
        provider: 'rapido',
        codUnsupported: true,
        error: 'Rapido COD delivery is disabled until RAPIDO_ALLOW_COD is verified.',
      };
    }

    const endpoint = `${baseUrl}/v1/delivery/orders`;
    const started = Date.now();
    const payload = {
      referenceId: req.taskId,
      pickup: {
        name: req.pickup.name,
        phone: req.pickup.phone,
        address: req.pickup.address,
        lat: req.pickup.lat,
        lng: req.pickup.lng,
      },
      drop: {
        name: req.drop.name,
        phone: req.drop.phone,
        address: req.drop.address,
        lat: req.drop.lat,
        lng: req.drop.lng,
      },
    };
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          ...(clientId ? { 'x-client-id': clientId } : {}),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
      const data: any = await res.json().catch(() => ({}));
      const ok = res.ok && Boolean(data?.orderId || data?.id);
      await logProviderCall({
        orderId: req.orderId,
        provider: 'rapido',
        endpoint,
        method: 'POST',
        environment: req.environment,
        requestPayload: payload,
        responsePayload: data,
        httpStatus: res.status,
        success: ok,
        error: ok ? '' : data?.message || `HTTP ${res.status}`,
        durationMs: Date.now() - started,
      });
      if (!ok) {
        return { ok: false, provider: 'rapido', error: data?.message || `Rapido HTTP ${res.status}` };
      }
      return {
        ok: true,
        provider: 'rapido',
        externalOrderId: data.orderId || data.id,
        trackingUrl: data.trackingUrl || '',
        status: 'Rider Assigned',
      };
    } catch (err: any) {
      return { ok: false, provider: 'rapido', error: err?.message || 'Rapido API error' };
    }
  },

  async cancelBooking(externalOrderId, environment) {
    const { apiKey, baseUrl } = getRapidoConfig(environment);
    if (!apiKey) return { ok: false, provider: 'rapido', unconfigured: true, error: 'RAPIDO_API_KEY not set' };
    try {
      const res = await fetch(`${baseUrl}/v1/delivery/orders/${encodeURIComponent(externalOrderId)}/cancel`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      return { ok: res.ok, provider: 'rapido' };
    } catch (err: any) {
      return { ok: false, provider: 'rapido', error: err?.message };
    }
  },
};

function getShiprocketConfig() {
  return {
    email: (process.env.SHIPROCKET_EMAIL || '').trim(),
    password: (process.env.SHIPROCKET_PASSWORD || '').trim(),
    pickupLocation: (process.env.SHIPROCKET_PICKUP_LOCATION || 'Primary').trim(),
    baseUrl: (process.env.SHIPROCKET_BASE_URL || 'https://apiv2.shiprocket.in/v1/external')
      .trim()
      .replace(/\/$/, ''),
  };
}

let cachedShiprocketToken: { token: string; expiresAt: number } | null = null;

async function getShiprocketAuthToken(
  forceRefresh = false,
  environment = 'production'
): Promise<{ ok: boolean; token?: string; error?: string }> {
  const { email, password, baseUrl } = getShiprocketConfig();
  if (!email || !password) {
    return {
      ok: false,
      error: 'Missing SHIPROCKET_EMAIL or SHIPROCKET_PASSWORD environment variables on server.',
    };
  }
  if (!forceRefresh && cachedShiprocketToken && cachedShiprocketToken.expiresAt > Date.now()) {
    return { ok: true, token: cachedShiprocketToken.token };
  }

  const endpoint = `${baseUrl}/auth/login`;
  const started = Date.now();
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const data: any = await res.json().catch(() => ({}));
    const ok = res.ok && Boolean(data?.token);
    await logProviderCall({
      provider: 'shiprocket',
      endpoint,
      method: 'POST',
      environment,
      requestPayload: { email, password },
      responsePayload: data,
      httpStatus: res.status,
      success: ok,
      error: ok ? '' : data?.message || `Shiprocket auth HTTP ${res.status}`,
      durationMs: Date.now() - started,
    });
    if (!ok) {
      return { ok: false, error: data?.message || `Shiprocket auth failed (HTTP ${res.status})` };
    }
    // Shiprocket tokens last 240h (10 days); cache safely for 9 days
    cachedShiprocketToken = {
      token: data.token,
      expiresAt: Date.now() + 9 * 24 * 60 * 60 * 1000,
    };
    return { ok: true, token: data.token };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Failed to authenticate with Shiprocket' };
  }
}

export const shiprocketAdapter: ExternalDeliveryAdapter = {
  key: 'shiprocket',
  displayName: 'Shiprocket / Quick Delivery API',

  isConfigured() {
    const { email, password } = getShiprocketConfig();
    return Boolean(email && password);
  },

  supportsCod() {
    return process.env.SHIPROCKET_ALLOW_COD === 'true';
  },

  async testConnection(environment) {
    if (!this.isConfigured(environment)) {
      return {
        connected: false,
        configured: false,
        environment,
        message: 'Set SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD in server environment variables.',
      };
    }
    const auth = await getShiprocketAuthToken(true, environment);
    return {
      connected: auth.ok,
      configured: true,
      environment,
      message: auth.ok ? 'Connected & authenticated with Shiprocket API v2' : auth.error || 'Authentication failed',
    };
  },

  async createBooking(req) {
    if (!this.isConfigured(req.environment)) {
      return {
        ok: false,
        provider: 'shiprocket',
        unconfigured: true,
        error: 'SHIPROCKET_EMAIL or SHIPROCKET_PASSWORD not set on server.',
      };
    }
    if (req.isCod && !this.supportsCod()) {
      return {
        ok: false,
        provider: 'shiprocket',
        codUnsupported: true,
        error: 'Shiprocket COD is disabled until SHIPROCKET_ALLOW_COD=true is verified.',
      };
    }

    const auth = await getShiprocketAuthToken(false, req.environment);
    if (!auth.ok || !auth.token) {
      return { ok: false, provider: 'shiprocket', error: auth.error };
    }

    const { pickupLocation, baseUrl } = getShiprocketConfig();
    const endpoint = `${baseUrl}/orders/create/adhoc`;
    const started = Date.now();
    const fullName = (req.drop.name || 'Customer').trim();
    const [firstName, ...restName] = fullName.split(/\s+/);
    const payload = {
      order_id: req.orderId,
      order_date: new Date().toISOString().slice(0, 16).replace('T', ' '),
      pickup_location: pickupLocation,
      billing_customer_name: firstName || 'Customer',
      billing_last_name: restName.join(' ') || '-',
      billing_address: req.drop.address || 'Tirunelveli',
      billing_city: 'Tirunelveli',
      billing_pincode: req.drop.pincode || '627001',
      billing_state: 'Tamil Nadu',
      billing_country: 'India',
      billing_phone: String(req.drop.phone || '').replace(/\D/g, '').slice(-10) || '9000000000',
      shipping_is_billing: true,
      order_items: [
        {
          name: `Rappani Order ${req.orderId}`,
          sku: req.taskId,
          units: 1,
          selling_price: Math.max(1, Number(req.codAmount || 100)),
        },
      ],
      payment_method: req.isCod ? 'COD' : 'Prepaid',
      sub_total: Math.max(1, Number(req.codAmount || 100)),
      length: 15,
      breadth: 15,
      height: 10,
      weight: 0.5,
    };

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), Math.min(req.timeoutMs || 15000, 30000));
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${auth.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      clearTimeout(timer);
      const data: any = await res.json().catch(() => ({}));
      const ok = res.ok && Boolean(data?.order_id || data?.shipment_id);

      await logProviderCall({
        orderId: req.orderId,
        provider: 'shiprocket',
        endpoint,
        method: 'POST',
        environment: req.environment,
        requestPayload: payload,
        responsePayload: data,
        httpStatus: res.status,
        success: ok,
        error: ok ? '' : data?.message || `Shiprocket HTTP ${res.status}`,
        durationMs: Date.now() - started,
      });

      if (!ok) {
        if (res.status === 401) cachedShiprocketToken = null;
        return {
          ok: false,
          provider: 'shiprocket',
          error: data?.message || `Shiprocket booking failed (HTTP ${res.status})`,
        };
      }

      const trackingUrl = data?.awb_code
        ? `https://shiprocket.co/tracking/${data.awb_code}`
        : '';
      return {
        ok: true,
        provider: 'shiprocket',
        externalOrderId: String(data.order_id || data.shipment_id),
        trackingUrl,
        status: 'Rider Assigned',
      };
    } catch (err: any) {
      return { ok: false, provider: 'shiprocket', error: err?.message || 'Shiprocket API error' };
    }
  },

  async cancelBooking(externalOrderId, environment) {
    const auth = await getShiprocketAuthToken(false, environment);
    if (!auth.ok || !auth.token) {
      return { ok: false, provider: 'shiprocket', error: auth.error };
    }
    const { baseUrl } = getShiprocketConfig();
    try {
      const res = await fetch(`${baseUrl}/orders/cancel`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${auth.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ids: [Number(externalOrderId) || externalOrderId] }),
      });
      return { ok: res.ok, provider: 'shiprocket' };
    } catch (err: any) {
      return { ok: false, provider: 'shiprocket', error: err?.message };
    }
  },
};

export const EXTERNAL_PROVIDER_REGISTRY: Record<string, ExternalDeliveryAdapter> = {
  porter: porterAdapter,
  shiprocket: shiprocketAdapter,
  rapido: rapidoAdapter,
};

export function createDemoExternalBooking(req: ProviderBookingRequest): ProviderResult {
  const extId = `DEMO_EXT_${Date.now().toString().slice(-6)}`;
  return {
    ok: true,
    isDemo: true,
    provider: 'demo_external',
    externalOrderId: extId,
    trackingUrl: '',
    status: 'Rider Assigned',
    driverName: 'DEMO External Rider (Simulated)',
    driverPhone: '9000000000',
    vehicleNumber: 'TN 72 DEMO 01',
    etaText: '18 mins (DEMO)',
    fareEstimate: 35,
  };
}

export function getProvidersPublicSummary(settings: any) {
  return [
    {
      key: 'shiprocket',
      displayName: shiprocketAdapter.displayName,
      enabled: Boolean(settings?.providers?.shiprocket?.enabled),
      environment: settings?.providers?.shiprocket?.environment || 'production',
      configured: shiprocketAdapter.isConfigured(settings?.providers?.shiprocket?.environment || 'production'),
      supportsCod: shiprocketAdapter.supportsCod(),
    },
    {
      key: 'porter',
      displayName: porterAdapter.displayName,
      enabled: Boolean(settings?.providers?.porter?.enabled),
      environment: settings?.providers?.porter?.environment || 'sandbox',
      configured: porterAdapter.isConfigured(settings?.providers?.porter?.environment || 'sandbox'),
      supportsCod: porterAdapter.supportsCod(),
    },
    {
      key: 'rapido',
      displayName: rapidoAdapter.displayName,
      enabled: Boolean(settings?.providers?.rapido?.enabled),
      environment: settings?.providers?.rapido?.environment || 'sandbox',
      configured: rapidoAdapter.isConfigured(settings?.providers?.rapido?.environment || 'sandbox'),
      supportsCod: rapidoAdapter.supportsCod(),
    },
  ];
}
