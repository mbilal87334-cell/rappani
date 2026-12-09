import mongoose from 'mongoose';
import { extractCoordsFromMapsLink } from './src/utils/tirunelveli';
import { getEffectiveDeliverySettings } from './deliveryModels';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface PickupLocation extends LatLng {
  shopId: string;
  shopName: string;
  address: string;
  phone: string;
}

export interface ServiceabilityResult {
  serviceable: boolean;
  pickupConfigured: boolean;
  dropResolved: boolean;
  withinRadius: boolean;
  radiusKm: number;
  distanceKm: number | null;
  distanceMethod: 'google_road' | 'osrm_road' | 'haversine_estimate' | 'uncalculated';
  etaMinutes: number | null;
  deliveryCharge: number;
  baseDeliveryCharge: number;
  freeDeliveryAbove: number;
  pickup: PickupLocation | null;
  drop: LatLng | null;
  reason?: string;
}

export function computeEffectiveDeliveryFee(params: {
  orderAmount: number;
  baseDeliveryCharge: number;
  freeDeliveryAbove: number;
  deliveryMethod?: string;
}): number {
  if (params.deliveryMethod === 'pickup' || params.deliveryMethod === 'Store Pickup') return 0;
  const orderAmt = Number(params.orderAmount || 0);
  if (orderAmt <= 0) return 0;
  const charge = Math.max(0, Math.round(Number(params.baseDeliveryCharge || 0)));
  const threshold = Math.max(0, Math.round(Number(params.freeDeliveryAbove || 0)));
  if (threshold > 0 && orderAmt >= threshold) {
    return 0;
  }
  return charge;
}

export function haversineKm(a: LatLng, b: LatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lng - a.lng);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const h =
    sinDLat * sinDLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinDLon * sinDLon;
  return Number((2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h))).toFixed(2));
}

function parseCoord(v: any): number | null {
  if (v === null || v === undefined || v === '') return null;
  const num = Number(v);
  return Number.isFinite(num) && Math.abs(num) <= 180 ? num : null;
}

export async function resolveShopPickupLocation(shopId?: string): Promise<PickupLocation | null> {
  const targetShopId = shopId || 'main-shop';
  const Shop = mongoose.models.Shop;
  const shop: any = Shop
    ? await Shop.findOne({ id: targetShopId }).lean().catch(() => null)
    : null;

  const settings = await getEffectiveDeliverySettings(targetShopId);

  const shopLat = parseCoord(shop?.latitude);
  const shopLng = parseCoord(shop?.longitude);
  const cfgLat = parseCoord(settings?.pickupLat);
  const cfgLng = parseCoord(settings?.pickupLng);

  // Never hardcode or guess a pickup coordinate if Admin has not configured one
  const lat = shopLat !== null && shopLng !== null ? shopLat : cfgLat;
  const lng = shopLat !== null && shopLng !== null ? shopLng : cfgLng;

  if (lat === null || lng === null) {
    return null;
  }

  return {
    shopId: targetShopId,
    shopName: shop?.name || 'Rappani Store',
    address: shop?.address || shop?.location || settings?.pickupAddress || 'Tirunelveli',
    phone: shop?.phone || shop?.whatsapp || '',
    lat,
    lng,
  };
}

export function extractDropCoordinates(shippingAddress: any): LatLng | null {
  if (!shippingAddress) return null;
  if (typeof shippingAddress === 'string') {
    return extractCoordsFromMapsLink(shippingAddress);
  }
  const lat = parseCoord(shippingAddress.lat ?? shippingAddress.latitude);
  const lng = parseCoord(shippingAddress.lng ?? shippingAddress.longitude);
  if (lat !== null && lng !== null) return { lat, lng };

  if (shippingAddress.mapsLink) {
    return extractCoordsFromMapsLink(shippingAddress.mapsLink);
  }
  return null;
}

export async function geocodeTirunelveliAddress(shippingAddress: any): Promise<LatLng | null> {
  const direct = extractDropCoordinates(shippingAddress);
  if (direct) return direct;

  const queryParts: string[] = [];
  if (typeof shippingAddress === 'string') {
    queryParts.push(shippingAddress);
  } else if (shippingAddress && typeof shippingAddress === 'object') {
    if (shippingAddress.area) queryParts.push(shippingAddress.area);
    if (shippingAddress.street) queryParts.push(shippingAddress.street);
    if (shippingAddress.pincode) queryParts.push(shippingAddress.pincode);
    if (shippingAddress.addressText && queryParts.length === 0) {
      queryParts.push(shippingAddress.addressText);
    }
  }
  const q = queryParts.filter(Boolean).join(', ');
  if (!q) return null;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=${encodeURIComponent(
      `${q}, Tirunelveli, Tamil Nadu`
    )}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'RappaniStoreDelivery/1.0' },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data: any = await res.json();
    if (Array.isArray(data) && data.length > 0) {
      const lat = parseCoord(data[0].lat);
      const lng = parseCoord(data[0].lon);
      if (lat !== null && lng !== null) return { lat, lng };
    }
  } catch {
    // Graceful failure if external geocoder unavailable
  }
  return null;
}

export async function calculateDrivingDistance(
  pickup: LatLng,
  drop: LatLng
): Promise<{
  distanceKm: number;
  etaMinutes: number;
  method: 'google_road' | 'osrm_road' | 'haversine_estimate';
}> {
  const googleKey = (process.env.GOOGLE_MAPS_API_KEY || '').trim();
  if (googleKey) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const url = `https://maps.googleapis.com/maps/api/distancematrix/json?origins=${pickup.lat},${pickup.lng}&destinations=${drop.lat},${drop.lng}&mode=driving&key=${encodeURIComponent(
        googleKey
      )}`;
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) {
        const data: any = await res.json();
        const elem = data?.rows?.[0]?.elements?.[0];
        if (elem?.status === 'OK' && elem?.distance?.value >= 0) {
          return {
            distanceKm: Number((elem.distance.value / 1000).toFixed(2)),
            etaMinutes: Math.max(5, Math.round((elem.duration?.value || 600) / 60)),
            method: 'google_road',
          };
        }
      }
    } catch {
      // Fall through cleanly to OSRM
    }
  }

  const osrmBase = (process.env.OSRM_BASE_URL || 'https://router.project-osrm.org').replace(/\/$/, '');
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const url = `${osrmBase}/route/v1/driving/${pickup.lng},${pickup.lat};${drop.lng},${drop.lat}?overview=false`;
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (res.ok) {
      const data: any = await res.json();
      const route = data?.routes?.[0];
      if (route && typeof route.distance === 'number') {
        return {
          distanceKm: Number((route.distance / 1000).toFixed(2)),
          etaMinutes: Math.max(5, Math.round((route.duration || 600) / 60)),
          method: 'osrm_road',
        };
      }
    }
  } catch {
    // Fall through cleanly to road-adjusted Haversine estimate
  }

  const straightKm = haversineKm(pickup, drop);
  const roadEstimateKm = Number((straightKm * 1.2).toFixed(2));
  const etaMinutes = Math.max(8, Math.round((roadEstimateKm / 22) * 60 + 8)); // 22 km/h urban speed + prep
  return {
    distanceKm: roadEstimateKm,
    etaMinutes,
    method: 'haversine_estimate',
  };
}

export async function evaluateDeliveryServiceability(params: {
  shopId?: string;
  shippingAddress: any;
  allowGeocode?: boolean;
  orderAmount?: number;
}): Promise<ServiceabilityResult> {
  const settings = await getEffectiveDeliverySettings(params.shopId);
  const radiusKm = Number(settings?.radiusKm || 10);
  const baseDeliveryCharge = Math.max(0, Math.round(Number(settings?.defaultDeliveryCharge ?? 30)));
  const freeDeliveryAbove = Math.max(0, Math.round(Number(settings?.freeDeliveryAbove ?? 0)));
  const deliveryCharge =
    params.orderAmount !== undefined
      ? computeEffectiveDeliveryFee({
          orderAmount: params.orderAmount,
          baseDeliveryCharge,
          freeDeliveryAbove,
        })
      : baseDeliveryCharge;

  const pickup = await resolveShopPickupLocation(params.shopId);
  if (!pickup) {
    return {
      serviceable: false,
      pickupConfigured: false,
      dropResolved: false,
      withinRadius: false,
      radiusKm,
      distanceKm: null,
      distanceMethod: 'uncalculated',
      etaMinutes: null,
      deliveryCharge,
      baseDeliveryCharge,
      freeDeliveryAbove,
      pickup: null,
      drop: null,
      reason:
        'Store pickup coordinates have not been configured by Admin yet. Please ask Admin to set shop latitude & longitude in Delivery Settings.',
    };
  }

  const drop = params.allowGeocode
    ? await geocodeTirunelveliAddress(params.shippingAddress)
    : extractDropCoordinates(params.shippingAddress);

  if (!drop) {
    return {
      serviceable: false,
      pickupConfigured: true,
      dropResolved: false,
      withinRadius: false,
      radiusKm,
      distanceKm: null,
      distanceMethod: 'uncalculated',
      etaMinutes: null,
      deliveryCharge,
      baseDeliveryCharge,
      freeDeliveryAbove,
      pickup,
      drop: null,
      reason: `Please pin your delivery location on the map so we can verify the ${radiusKm} KM delivery radius.`,
    };
  }

  const dist = await calculateDrivingDistance(pickup, drop);
  const withinRadius = dist.distanceKm <= radiusKm;

  return {
    serviceable: withinRadius,
    pickupConfigured: true,
    dropResolved: true,
    withinRadius,
    radiusKm,
    distanceKm: dist.distanceKm,
    distanceMethod: dist.method,
    etaMinutes: dist.etaMinutes,
    deliveryCharge,
    baseDeliveryCharge,
    freeDeliveryAbove,
    pickup,
    drop,
    reason: withinRadius
      ? `Instant delivery available (${dist.distanceKm} KM away, est. ${dist.etaMinutes} mins)`
      : `Delivery is only available within ${radiusKm} KM of ${pickup.shopName}. Your location is ${dist.distanceKm} KM away — please switch to Store Pickup.`,
  };
}
