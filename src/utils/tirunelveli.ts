export const TIRUNELVELI_STATE = 'Tamil Nadu';
export const TIRUNELVELI_DISTRICT = 'Tirunelveli';

export const TIRUNELVELI_AREAS: string[] = [
  'Tirunelveli City',
  'Melapalayam',
  'Palayamkottai',
  'Tirunelveli Town',
  'Tirunelveli Junction',
  'Vannarpettai',
  'Pettai',
  'Thatchanallur',
  'Perumalpuram',
  'NGO Colony',
  'Maharaja Nagar',
  'High Ground',
  'Reddiarpatti',
  'Ambasamudram',
  'Cheranmahadevi',
  'Kalakkad',
  'Nanguneri',
  'Valliyoor',
  'Tisayanvilai',
  'Moolakaraipatti',
  'Papanasam',
  'Manur',
  'Radhapuram',
  'Other Tirunelveli Area',
];

const TIRUNELVELI_KEYWORDS = [
  'tirunelveli',
  'thirunelveli',
  'nellai',
  'palayamkottai',
  'melapalayam',
  'vannarpettai',
  'thatchanallur',
  'perumalpuram',
  'pettai',
  'ambasamudram',
  'cheranmahadevi',
  'kalakkad',
  'nanguneri',
  'valliyoor',
  'tisayanvilai',
  'moolakaraipatti',
  'papanasam',
  'manur',
  'radhapuram',
];

/** Tirunelveli postal codes begin with 627 (627001 - 627999). */
export function isTirunelveliPincode(pin?: string | null): boolean {
  if (!pin) return false;
  return /^627\d{3}$/.test(String(pin).trim());
}

/** Generous geographic bounds covering Tirunelveli District. */
export function isTirunelveliCoordinates(lat?: number | null, lng?: number | null): boolean {
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return false;
  }
  return lat >= 8.10 && lat <= 9.10 && lng >= 77.15 && lng <= 78.10;
}

export function extractCoordsFromMapsLink(link?: string | null): { lat: number; lng: number } | null {
  if (!link) return null;
  const match = String(link).match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
  if (!match) return null;
  const lat = parseFloat(match[1]);
  const lng = parseFloat(match[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng };
}

export function isTirunelveliDistrictName(district?: string | null): boolean {
  if (!district) return false;
  const lower = String(district).trim().toLowerCase();
  return lower.includes('tirunelveli') || lower.includes('thirunelveli') || lower === 'nellai';
}

export function isTirunelveliText(text?: string | null): boolean {
  if (!text) return false;
  const lower = String(text).toLowerCase();
  if (TIRUNELVELI_KEYWORDS.some((kw) => lower.includes(kw))) return true;
  const pinMatch = lower.match(/\b627\d{3}\b/);
  return Boolean(pinMatch);
}

export function validateTirunelveliShippingAddress(
  shippingAddress: any,
  deliveryMethod?: string
): { valid: boolean; reason?: string } {
  if (deliveryMethod && deliveryMethod !== 'home') {
    return { valid: true };
  }

  if (!shippingAddress) {
    return { valid: false, reason: 'Please provide your Tirunelveli delivery address.' };
  }

  const rawText =
    typeof shippingAddress === 'string'
      ? shippingAddress
      : [
          shippingAddress.addressText,
          shippingAddress.houseNo,
          shippingAddress.street,
          shippingAddress.landmark,
          shippingAddress.area,
          shippingAddress.city,
          shippingAddress.district,
          shippingAddress.state,
          shippingAddress.pincode,
        ]
          .filter(Boolean)
          .join(' ');

  // 1. Validate coordinates if pinned on map
  if (typeof shippingAddress === 'object') {
    if (shippingAddress.lat !== undefined && shippingAddress.lng !== undefined) {
      if (!isTirunelveliCoordinates(Number(shippingAddress.lat), Number(shippingAddress.lng))) {
        return {
          valid: false,
          reason: 'Delivery is available only inside Tirunelveli! Please pin a location inside Tirunelveli.',
        };
      }
    }
    if (shippingAddress.mapsLink) {
      const coords = extractCoordsFromMapsLink(shippingAddress.mapsLink);
      if (coords && !isTirunelveliCoordinates(coords.lat, coords.lng)) {
        return {
          valid: false,
          reason: 'Delivery is available only inside Tirunelveli! Your pinned map location is outside Tirunelveli.',
        };
      }
    }
    if (shippingAddress.district && !isTirunelveliDistrictName(shippingAddress.district)) {
      return {
        valid: false,
        reason: 'Orders can only be delivered inside Tirunelveli District.',
      };
    }
    if (shippingAddress.pincode && !isTirunelveliPincode(shippingAddress.pincode)) {
      return {
        valid: false,
        reason: 'Delivery is available only inside Tirunelveli! Enter a valid Tirunelveli pincode (627xxx).',
      };
    }
  }

  // 2. Check any 6-digit pincode embedded inside text
  const embeddedPins = rawText.match(/\b\d{6}\b/g);
  if (embeddedPins && embeddedPins.length > 0) {
    const hasValidPin = embeddedPins.some((p) => isTirunelveliPincode(p));
    if (!hasValidPin) {
      return {
        valid: false,
        reason: 'Delivery is available only inside Tirunelveli! Pincode must be a Tirunelveli pincode (627xxx).',
      };
    }
  }

  // 3. Ensure text indicates Tirunelveli / known Tirunelveli area / 627xxx pincode
  if (!isTirunelveliText(rawText)) {
    return {
      valid: false,
      reason: 'Orders are accepted only inside Tirunelveli! Please enter a Tirunelveli address.',
    };
  }

  return { valid: true };
}
