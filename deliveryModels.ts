import mongoose from 'mongoose';

export const DELIVERY_STATUSES = [
  'Order Confirmed',
  'Finding Rider',
  'Rider Assigned',
  'Rider Accepted',
  'Preparing Order',
  'Ready for Pickup',
  'Picked Up',
  'Out for Delivery',
  'Delivered',
  'Delivery Failed',
  'Cancelled',
] as const;

export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

/** Maps fine-grained 11-step Delivery Status onto existing Order status/trackingStatus without losing legacy flow. */
export function mapDeliveryStatusToOrderFields(deliveryStatus: string): {
  status?: string;
  trackingStatus?: string;
} {
  switch (deliveryStatus) {
    case 'Order Confirmed':
    case 'Finding Rider':
    case 'Rider Assigned':
    case 'Rider Accepted':
    case 'Preparing Order':
      return { status: 'Processing', trackingStatus: 'Processing' };
    case 'Ready for Pickup':
      return { status: 'Packed', trackingStatus: 'Packed' };
    case 'Picked Up':
      return { status: 'Shipped', trackingStatus: 'Shipped' };
    case 'Out for Delivery':
      return { status: 'Out For Delivery', trackingStatus: 'Out For Delivery' };
    case 'Delivered':
      return { status: 'Delivered', trackingStatus: 'Delivered' };
    case 'Delivery Failed':
      return { status: 'Processing', trackingStatus: 'Delivery Failed' };
    case 'Cancelled':
      return { status: 'Cancelled', trackingStatus: 'Cancelled' };
    default:
      return {};
  }
}

const deliveryPartnerSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, unique: true, index: true },
    passwordHash: { type: String, required: true },
    vehicleType: {
      type: String,
      enum: ['Bike', 'Scooter', 'Cycle', 'Van'],
      default: 'Bike',
    },
    vehicleNumber: { type: String, default: '' },
    shopIds: { type: [String], default: [], index: true }, // Empty = can serve all shops; non-empty = shop-scoped
    isActive: { type: Boolean, default: true, index: true },
    isAvailable: { type: Boolean, default: true, index: true },
    isDemo: { type: Boolean, default: false },
    currentLat: { type: Number, default: null },
    currentLng: { type: Number, default: null },
    lastLocationAt: { type: Date, default: null },
    activeOrderId: { type: String, default: null, index: true },
    totalDeliveries: { type: Number, default: 0 },
  },
  { timestamps: true }
);

deliveryPartnerSchema.index({ isActive: 1, isAvailable: 1, activeOrderId: 1 });

const deliveryTaskSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    orderId: { type: String, required: true, unique: true, index: true },
    shopId: { type: String, required: true, default: 'main-shop', index: true },
    deliveryMode: {
      type: String,
      enum: ['hybrid_auto', 'external', 'own_rider', 'manual'],
      default: 'hybrid_auto',
    },
    provider: { type: String, default: 'unassigned', index: true }, // 'internal' | 'porter' | 'rapido' | 'custom' | 'demo_external' | 'unassigned'
    isDemo: { type: Boolean, default: false },
    status: {
      type: String,
      enum: DELIVERY_STATUSES,
      default: 'Order Confirmed',
      index: true,
    },
    pickup: {
      shopId: String,
      shopName: String,
      address: String,
      lat: Number,
      lng: Number,
      phone: String,
    },
    drop: {
      customerName: String,
      customerPhone: String,
      address: String,
      pincode: String,
      lat: Number,
      lng: Number,
    },
    distanceKm: { type: Number, default: null },
    distanceMethod: { type: String, default: 'uncalculated' },
    etaMinutes: { type: Number, default: null },
    deliveryCharge: { type: Number, default: 0 },
    paymentMethod: { type: String, default: 'Cash on Delivery' },
    paymentStatus: { type: String, default: 'Pending' },
    isCod: { type: Boolean, default: false },
    riderId: { type: String, default: null, index: true },
    riderName: { type: String, default: '' },
    riderPhone: { type: String, default: '' },
    riderVehicle: { type: String, default: '' },
    externalBooking: {
      provider: { type: String, default: '' },
      externalOrderId: { type: String, default: '' },
      trackingUrl: { type: String, default: '' },
      status: { type: String, default: '' },
      rawStatus: { type: String, default: '' },
      driverName: { type: String, default: '' },
      driverPhone: { type: String, default: '' },
      vehicleNumber: { type: String, default: '' },
      etaText: { type: String, default: '' },
      fareEstimate: { type: Number, default: 0 },
    },
    liveLocation: {
      lat: { type: Number, default: null },
      lng: { type: Number, default: null },
      heading: { type: Number, default: null },
      speed: { type: Number, default: null },
      updatedAt: { type: Date, default: null },
    },
    rejectedRiderIds: { type: [String], default: [] },
    assignmentLockedAt: { type: Date, default: null },
    failureReason: { type: String, default: '' },
    timeline: [
      {
        status: { type: String, required: true },
        actorRole: { type: String, default: 'system' },
        actorId: { type: String, default: '' },
        note: { type: String, default: '' },
        timestamp: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true }
);

deliveryTaskSchema.index({ shopId: 1, status: 1, createdAt: -1 });

const deliverySettingsSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, index: true }, // 'global' or 'shop:<shopId>'
    shopId: { type: String, default: '' },
    radiusKm: { type: Number, default: 10, min: 0.5, max: 100 },
    migratedTo10Km: { type: Boolean, default: false },
    defaultDeliveryCharge: { type: Number, default: 30, min: 0 },
    freeDeliveryAbove: { type: Number, default: 0, min: 0 },
    ownDeliveryEnabled: { type: Boolean, default: true },
    priorityMode: {
      type: String,
      enum: ['external_first', 'own_first', 'manual'],
      default: 'external_first',
    },
    autoAssignEnabled: { type: Boolean, default: true },
    bookingTimeoutSeconds: { type: Number, default: 45, min: 5, max: 300 },
    fallbackToOwnOnExternalFail: { type: Boolean, default: true },
    demoModeEnabled: { type: Boolean, default: false },
    pickupLat: { type: Number, default: null },
    pickupLng: { type: Number, default: null },
    pickupAddress: { type: String, default: '' },
    providers: {
      porter: {
        enabled: { type: Boolean, default: false },
        environment: { type: String, enum: ['sandbox', 'production'], default: 'sandbox' },
        supportsCod: { type: Boolean, default: false },
      },
      shiprocket: {
        enabled: { type: Boolean, default: false },
        environment: { type: String, enum: ['sandbox', 'production'], default: 'production' },
        supportsCod: { type: Boolean, default: false },
      },
      rapido: {
        enabled: { type: Boolean, default: false },
        environment: { type: String, enum: ['sandbox', 'production'], default: 'sandbox' },
        supportsCod: { type: Boolean, default: false },
      },
    },
  },
  { timestamps: true }
);

const deliveryApiLogSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    orderId: { type: String, default: '', index: true },
    provider: { type: String, required: true, index: true },
    endpoint: { type: String, required: true },
    method: { type: String, default: 'POST' },
    environment: { type: String, default: 'sandbox' },
    requestMasked: { type: mongoose.Schema.Types.Mixed, default: null },
    responseMasked: { type: mongoose.Schema.Types.Mixed, default: null },
    httpStatus: { type: Number, default: 0 },
    success: { type: Boolean, default: false, index: true },
    error: { type: String, default: '' },
    durationMs: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export const DeliveryPartner: mongoose.Model<any> =
  (mongoose.models.DeliveryPartner as mongoose.Model<any>) ||
  mongoose.model<any>('DeliveryPartner', deliveryPartnerSchema);

export const DeliveryTask: mongoose.Model<any> =
  (mongoose.models.DeliveryTask as mongoose.Model<any>) ||
  mongoose.model<any>('DeliveryTask', deliveryTaskSchema);

export const DeliverySettings: mongoose.Model<any> =
  (mongoose.models.DeliverySettings as mongoose.Model<any>) ||
  mongoose.model<any>('DeliverySettings', deliverySettingsSchema);

export const DeliveryApiLog: mongoose.Model<any> =
  (mongoose.models.DeliveryApiLog as mongoose.Model<any>) ||
  mongoose.model<any>('DeliveryApiLog', deliveryApiLogSchema);

let bootstrapped = false;

export async function ensureDeliveryDefaults(): Promise<void> {
  if (bootstrapped) return;
  try {
    await DeliverySettings.updateOne(
      { key: 'global' },
      { $setOnInsert: { key: 'global', radiusKm: 10, priorityMode: 'external_first', migratedTo10Km: true } },
      { upsert: true }
    );
    // One-time upgrade for initial 5 KM seed records to the new 10 KM standard
    const existingGlobal: any = await DeliverySettings.findOne({ key: 'global' }).lean().catch(() => null);
    if (existingGlobal && !existingGlobal.migratedTo10Km && Number(existingGlobal.radiusKm) === 5) {
      await DeliverySettings.updateOne(
        { key: 'global' },
        { $set: { radiusKm: 10, migratedTo10Km: true } }
      );
    }
    bootstrapped = true;
  } catch (err) {
    console.error('[DeliveryModels] Failed to bootstrap defaults:', err);
  }
}

export async function getEffectiveDeliverySettings(shopId?: string): Promise<any> {
  await ensureDeliveryDefaults();
  const [globalDoc, shopDoc, settingCharge, settingFreeAbove] = await Promise.all([
    DeliverySettings.findOne({ key: 'global' }).lean().catch(() => null),
    shopId && shopId !== 'main-shop'
      ? DeliverySettings.findOne({ key: `shop:${shopId}` }).lean().catch(() => null)
      : Promise.resolve(null),
    mongoose.models.Setting
      ? mongoose.models.Setting.findOne({ key: 'delivery_charge' }).lean().catch(() => null)
      : Promise.resolve(null),
    mongoose.models.Setting
      ? mongoose.models.Setting.findOne({ key: 'free_delivery_min_order' }).lean().catch(() => null)
      : Promise.resolve(null),
  ]);

  const g: any = globalDoc || {
    key: 'global',
    radiusKm: 10,
    defaultDeliveryCharge: 30,
    freeDeliveryAbove: 0,
    ownDeliveryEnabled: true,
    priorityMode: 'external_first',
    autoAssignEnabled: true,
    bookingTimeoutSeconds: 45,
    fallbackToOwnOnExternalFail: true,
    demoModeEnabled: false,
    pickupLat: null,
    pickupLng: null,
    pickupAddress: '',
    providers: {
      porter: { enabled: false, environment: 'sandbox', supportsCod: false },
      shiprocket: { enabled: false, environment: 'production', supportsCod: false },
      rapido: { enabled: false, environment: 'sandbox', supportsCod: false },
    },
  };

  const websiteCharge = Number((settingCharge as any)?.value);
  const charge =
    Number.isFinite(websiteCharge) && websiteCharge >= 0
      ? websiteCharge
      : Number(g.defaultDeliveryCharge ?? 30);

  const websiteFreeAbove = Number((settingFreeAbove as any)?.value);
  const freeDeliveryAbove =
    (settingFreeAbove as any)?.value !== undefined &&
    String((settingFreeAbove as any)?.value).trim() !== '' &&
    Number.isFinite(websiteFreeAbove) &&
    websiteFreeAbove >= 0
      ? Math.round(websiteFreeAbove)
      : Math.max(0, Math.round(Number(g.freeDeliveryAbove ?? 0)));

  if (!shopDoc) {
    return { ...g, defaultDeliveryCharge: charge, freeDeliveryAbove };
  }

  return {
    ...g,
    ...shopDoc,
    radiusKm: Number((shopDoc as any).radiusKm || g.radiusKm || 10),
    defaultDeliveryCharge: charge,
    freeDeliveryAbove,
    providers: g.providers,
  };
}
