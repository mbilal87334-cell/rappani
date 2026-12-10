export function getIstNowMinutes(now: Date = new Date()): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Kolkata',
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
    }).formatToParts(now);
    const hRaw = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
    const mRaw = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    const h = hRaw === 24 ? 0 : hRaw;
    return h * 60 + mRaw;
  } catch {
    // Fallback IST = UTC + 330 minutes
    const utcMins = now.getUTCHours() * 60 + now.getUTCMinutes();
    return (utcMins + 330) % 1440;
  }
}

export function parseTimeToMinutes(value?: string | null): number | null {
  if (!value) return null;
  const s = String(value).trim().toUpperCase();
  if (!s) return null;

  const amPmMatch = s.match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)$/);
  if (amPmMatch) {
    let hours = parseInt(amPmMatch[1], 10);
    const mins = parseInt(amPmMatch[2] || '0', 10);
    const period = amPmMatch[3];
    if (hours < 1 || hours > 12 || mins < 0 || mins > 59) return null;
    if (period === 'AM') {
      if (hours === 12) hours = 0;
    } else if (period === 'PM') {
      if (hours !== 12) hours += 12;
    }
    return hours * 60 + mins;
  }

  const h24Match = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (h24Match) {
    const hours = parseInt(h24Match[1], 10);
    const mins = parseInt(h24Match[2], 10);
    if (hours < 0 || hours > 23 || mins < 0 || mins > 59) return null;
    return hours * 60 + mins;
  }

  return null;
}

export function to24HourInput(value?: string | null): string {
  const mins = parseTimeToMinutes(value);
  if (mins === null) return '';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function to12HourDisplay(value?: string | null): string {
  if (!value) return '';
  const mins = parseTimeToMinutes(value);
  if (mins === null) return String(value).trim();
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
}

export function isWithinTimeRange(
  openStr?: string | null,
  closeStr?: string | null,
  now: Date = new Date()
): boolean {
  const openMins = parseTimeToMinutes(openStr);
  const closeMins = parseTimeToMinutes(closeStr);
  if (openMins === null || closeMins === null) {
    return true;
  }
  if (openMins === closeMins) {
    return true;
  }
  const currentMins = getIstNowMinutes(now);
  if (openMins < closeMins) {
    return currentMins >= openMins && currentMins < closeMins;
  }
  // Overnight window (e.g. 08:00 PM to 02:00 AM)
  return currentMins >= openMins || currentMins < closeMins;
}

export interface ShopOpenStatus {
  isOpen: boolean;
  openingTime: string;
  closingTime: string;
  reason: string;
}

export function evaluateShopOpenStatus(shop?: any, now: Date = new Date()): ShopOpenStatus {
  const openingTime = to12HourDisplay(shop?.openingTime) || '09:00 AM';
  const closingTime = to12HourDisplay(shop?.closingTime) || '09:00 PM';
  const shopName = shop?.name || 'This shop';

  if (!shop) {
    return { isOpen: true, openingTime, closingTime, reason: '' };
  }
  if (shop.status && shop.status !== 'active') {
    return {
      isOpen: false,
      openingTime,
      closingTime,
      reason: `${shopName} is currently unavailable for orders.`,
    };
  }
  if (shop.isOpen === false) {
    return {
      isOpen: false,
      openingTime,
      closingTime,
      reason: `${shopName} is currently closed. Ordering hours: ${openingTime} - ${closingTime}.`,
    };
  }
  if (!isWithinTimeRange(openingTime, closingTime, now)) {
    return {
      isOpen: false,
      openingTime,
      closingTime,
      reason: `${shopName} is closed right now. Orders are accepted only during open hours (${openingTime} - ${closingTime}).`,
    };
  }
  return { isOpen: true, openingTime, closingTime, reason: '' };
}

export interface ProductOrderabilityResult {
  allowed: boolean;
  reason: string;
  shopStatus: ShopOpenStatus;
}

export function evaluateProductOrderability(
  product?: any,
  shop?: any,
  now: Date = new Date()
): ProductOrderabilityResult {
  const shopStatus = evaluateShopOpenStatus(shop, now);
  if (!shopStatus.isOpen) {
    return { allowed: false, reason: shopStatus.reason, shopStatus };
  }

  const fromRaw = product?.availableFrom ? String(product.availableFrom).trim() : '';
  const toRaw = product?.availableTo ? String(product.availableTo).trim() : '';
  if (fromRaw && toRaw && !isWithinTimeRange(fromRaw, toRaw, now)) {
    const fromDisp = to12HourDisplay(fromRaw) || fromRaw;
    const toDisp = to12HourDisplay(toRaw) || toRaw;
    return {
      allowed: false,
      reason: `${product?.name || 'This item'} can be ordered only between ${fromDisp} and ${toDisp}.`,
      shopStatus,
    };
  }

  return { allowed: true, reason: '', shopStatus };
}
