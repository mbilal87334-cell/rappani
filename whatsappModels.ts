import mongoose from 'mongoose';

export interface IWhatsAppCartItem {
  productId: string;
  name: string;
  price: number;
  effectivePrice: number;
  quantity: number;
  shopId: string;
  image?: string;
}

const whatsAppConversationSchema = new mongoose.Schema(
  {
    phone: { type: String, required: true, unique: true, index: true },
    rawPhone: { type: String, default: '' },
    customerName: { type: String, default: '' },
    language: { type: String, enum: ['en', 'ta'], default: 'en' },
    state: { type: String, default: 'MAIN_MENU' },
    selectedShopId: { type: String, default: '' },
    selectedCategory: { type: String, default: '' },
    selectedProductId: { type: String, default: '' },
    pageOffset: { type: Number, default: 0 },
    cart: [
      {
        productId: String,
        name: String,
        price: Number,
        effectivePrice: Number,
        quantity: Number,
        shopId: String,
        image: String,
      },
    ],
    couponCode: { type: String, default: '' },
    draftOrder: {
      customerName: { type: String, default: '' },
      deliveryMethod: { type: String, default: 'Home Delivery' },
      address: { type: String, default: '' },
      pincode: { type: String, default: '' },
      instructions: { type: String, default: '' },
      paymentMethod: { type: String, default: 'Cash on Delivery' },
      idempotencyKey: { type: String, default: '' },
      awaitingPaymentOrderId: { type: String, default: '' },
    },
    pendingRequest: {
      orderId: { type: String, default: '' },
      type: { type: String, default: 'cancel' },
      reason: { type: String, default: '' },
    },
    humanTakeover: { type: Boolean, default: false, index: true },
    humanTakeoverBy: { type: String, default: '' },
    assignedShopId: { type: String, default: '', index: true },
    consentOptIn: { type: Boolean, default: true },
    lastMessageText: { type: String, default: '' },
    lastMessageAt: { type: Date, default: Date.now, index: true },
    unreadCount: { type: Number, default: 0 },
    channel: { type: String, enum: ['cloud', 'baileys'], default: 'cloud' },
  },
  { timestamps: true }
);

const whatsAppMessageLogSchema = new mongoose.Schema(
  {
    wamid: { type: String, index: true, sparse: true },
    direction: { type: String, enum: ['in', 'out'], required: true, index: true },
    phone: { type: String, required: true, index: true },
    shopId: { type: String, default: '', index: true },
    channel: { type: String, enum: ['cloud', 'baileys', 'system'], default: 'cloud' },
    messageType: { type: String, default: 'text' },
    body: { type: String, default: '' },
    templateName: { type: String, default: '' },
    status: {
      type: String,
      enum: ['queued', 'sent', 'delivered', 'read', 'failed', 'received'],
      default: 'sent',
      index: true,
    },
    retries: { type: Number, default: 0 },
    maxRetries: { type: Number, default: 3 },
    nextRetryAt: { type: Date, default: null },
    retryPayload: { type: mongoose.Schema.Types.Mixed, default: null },
    error: { type: String, default: '' },
    meta: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true }
);

const whatsAppOrderRequestSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    orderId: { type: String, required: true, index: true },
    customerPhone: { type: String, required: true, index: true },
    customerName: { type: String, default: '' },
    shopIds: [{ type: String, index: true }],
    type: { type: String, enum: ['cancel', 'return', 'refund'], required: true },
    reason: { type: String, required: true },
    details: { type: String, default: '' },
    paymentMethod: { type: String, default: 'Cash on Delivery' },
    paymentStatus: { type: String, default: 'Pending' },
    paymentId: { type: String, default: '' },
    paymentVerified: { type: Boolean, default: false },
    refundAmount: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['Pending', 'Approved', 'Rejected', 'Refunded'],
      default: 'Pending',
      index: true,
    },
    adminNotes: { type: String, default: '' },
    processedBy: { type: String, default: '' },
    processedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

const whatsAppTemplateSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, index: true },
    displayName: { type: String, required: true },
    category: {
      type: String,
      enum: ['UTILITY', 'MARKETING', 'AUTHENTICATION'],
      default: 'UTILITY',
    },
    language: { type: String, default: 'en' },
    header: { type: String, default: '' },
    body: { type: String, required: true },
    footer: { type: String, default: 'Rappani Store • Tirunelveli' },
    buttons: [{ type: String }],
    metaStatus: {
      type: String,
      enum: ['LOCAL_DRAFT', 'PENDING', 'APPROVED', 'REJECTED'],
      default: 'LOCAL_DRAFT',
    },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

const whatsAppBotConfigSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, index: true },
    shopId: { type: String, default: '' },
    botEnabled: { type: Boolean, default: true },
    cloudApiEnabled: { type: Boolean, default: true },
    baileysFallbackEnabled: { type: Boolean, default: true },
    defaultLanguage: { type: String, enum: ['en', 'ta'], default: 'en' },
    welcomeMessageEn: {
      type: String,
      default:
        'Welcome to *Rappani Store* (Tirunelveli)!\n\nHow can I help you today?',
    },
    welcomeMessageTa: {
      type: String,
      default:
        '*ரப்பானி ஸ்டோர் (திருநெல்வேலி)* உங்களை அன்புடன் வரவேற்கிறது!\n\nஇன்று நான் உங்களுக்கு எப்படி உதவலாம்?',
    },
    aiEnabled: { type: Boolean, default: true },
    aiSystemPrompt: {
      type: String,
      default:
        'You are the official customer support assistant for Rappani Store in Tirunelveli, Tamil Nadu. Answer politely in the customer language (English or Tamil). Only quote real prices, stock, offers, delivery rules, and order details provided in the grounded context. Never invent prices, stock, or order status. Home delivery is available strictly within Tirunelveli District (627xxx pincodes) with a single delivery charge per order.',
    },
    consentRequired: { type: Boolean, default: true },
    autoNotifyOrderCreated: { type: Boolean, default: true },
    autoNotifyStatusChange: { type: Boolean, default: true },
    autoNotifyPayment: { type: Boolean, default: true },
    autoNotifyOffers: { type: Boolean, default: false },
    supportPhone: { type: String, default: '' },
    businessHours: { type: String, default: '9:00 AM - 9:30 PM (Daily)' },
    notifyPhone: { type: String, default: '' },
  },
  { timestamps: true }
);

const whatsAppWebhookEventSchema = new mongoose.Schema({
  eventId: { type: String, required: true, unique: true, index: true },
  kind: { type: String, enum: ['wamid', 'order_idempotency'], required: true },
  meta: { type: mongoose.Schema.Types.Mixed, default: null },
  expiresAt: {
    type: Date,
    default: () => new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    index: { expires: 0 },
  },
});

export const WhatsAppConversation: mongoose.Model<any> =
  (mongoose.models.WhatsAppConversation as mongoose.Model<any>) ||
  mongoose.model<any>('WhatsAppConversation', whatsAppConversationSchema);

export const WhatsAppMessageLog: mongoose.Model<any> =
  (mongoose.models.WhatsAppMessageLog as mongoose.Model<any>) ||
  mongoose.model<any>('WhatsAppMessageLog', whatsAppMessageLogSchema);

export const WhatsAppOrderRequest: mongoose.Model<any> =
  (mongoose.models.WhatsAppOrderRequest as mongoose.Model<any>) ||
  mongoose.model<any>('WhatsAppOrderRequest', whatsAppOrderRequestSchema);

export const WhatsAppTemplate: mongoose.Model<any> =
  (mongoose.models.WhatsAppTemplate as mongoose.Model<any>) ||
  mongoose.model<any>('WhatsAppTemplate', whatsAppTemplateSchema);

export const WhatsAppBotConfig: mongoose.Model<any> =
  (mongoose.models.WhatsAppBotConfig as mongoose.Model<any>) ||
  mongoose.model<any>('WhatsAppBotConfig', whatsAppBotConfigSchema);

export const WhatsAppWebhookEvent: mongoose.Model<any> =
  (mongoose.models.WhatsAppWebhookEvent as mongoose.Model<any>) ||
  mongoose.model<any>('WhatsAppWebhookEvent', whatsAppWebhookEventSchema);

export const DEFAULT_WHATSAPP_TEMPLATES = [
  {
    name: 'order_confirmation',
    displayName: 'Order Confirmation',
    category: 'UTILITY',
    language: 'en',
    header: 'Order Confirmed',
    body: 'Hi {{1}}, your Rappani Store order *{{2}}* totaling ₹{{3}} ({{4}}) has been placed. Thank you for shopping with us!',
    footer: 'Rappani Store • Tirunelveli',
    buttons: ['Track Order', 'Main Menu'],
    metaStatus: 'LOCAL_DRAFT',
  },
  {
    name: 'order_status_update',
    displayName: 'Order Status Update',
    category: 'UTILITY',
    language: 'en',
    header: 'Order Status Update',
    body: 'Your Order *{{1}}* is now *{{2}}*! {{3}}',
    footer: 'Rappani Store • Tirunelveli',
    buttons: ['Track Order'],
    metaStatus: 'LOCAL_DRAFT',
  },
  {
    name: 'payment_success',
    displayName: 'Payment Success',
    category: 'UTILITY',
    language: 'en',
    header: 'Payment Received',
    body: 'Payment of ₹{{1}} for Order *{{2}}* (Txn: {{3}}) succeeded! Your order is being prepared.',
    footer: 'Rappani Store • Tirunelveli',
    buttons: ['Track Order'],
    metaStatus: 'LOCAL_DRAFT',
  },
  {
    name: 'payment_failed',
    displayName: 'Payment Failed / Pending',
    category: 'UTILITY',
    language: 'en',
    header: 'Payment Incomplete',
    body: 'Payment for Order *{{1}}* could not be completed. Please retry payment or switch to Cash on Delivery.',
    footer: 'Rappani Store • Tirunelveli',
    buttons: ['Place an Order', 'Support'],
    metaStatus: 'LOCAL_DRAFT',
  },
  {
    name: 'delivery_update',
    displayName: 'Out For Delivery / Delivered',
    category: 'UTILITY',
    language: 'en',
    header: 'Delivery Update',
    body: 'Order *{{1}}* update: *{{2}}*. Our Tirunelveli delivery partner will reach your address shortly.',
    footer: 'Rappani Store • Tirunelveli',
    buttons: ['Contact Support'],
    metaStatus: 'LOCAL_DRAFT',
  },
  {
    name: 'offer_promotion',
    displayName: 'Offers & Coupons Promotion',
    category: 'MARKETING',
    language: 'en',
    header: 'Special Offer at Rappani Store',
    body: 'Use coupon code *{{1}}* to save {{2}} on your next order at Rappani Store! Shop now on WhatsApp or rappanistore.com.',
    footer: 'Reply STOP to opt out of promotional messages',
    buttons: ['Browse Products', 'Offers & Coupons'],
    metaStatus: 'LOCAL_DRAFT',
  },
];

let bootstrapped = false;

export async function ensureWhatsAppDefaults(): Promise<void> {
  if (bootstrapped) return;
  try {
    await WhatsAppBotConfig.updateOne(
      { key: 'global' },
      { $setOnInsert: { key: 'global' } },
      { upsert: true }
    );
    for (const tpl of DEFAULT_WHATSAPP_TEMPLATES) {
      await WhatsAppTemplate.updateOne(
        { name: tpl.name },
        { $setOnInsert: tpl },
        { upsert: true }
      );
    }
    bootstrapped = true;
  } catch (err) {
    console.error('[WhatsAppModels] Failed to bootstrap defaults:', err);
  }
}

export async function getGlobalBotConfig(): Promise<any> {
  await ensureWhatsAppDefaults();
  const doc = await WhatsAppBotConfig.findOne({ key: 'global' }).lean();
  return doc || { key: 'global', botEnabled: true, aiEnabled: true, defaultLanguage: 'en' };
}
