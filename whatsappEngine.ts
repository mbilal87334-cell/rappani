import crypto from 'crypto';
import mongoose from 'mongoose';
import Razorpay from 'razorpay';
import { validateTirunelveliShippingAddress } from './src/utils/tirunelveli';
import { evaluateProductOrderability, evaluateShopOpenStatus } from './src/utils/shopTiming';
import { computeEffectiveDeliveryFee } from './deliveryDistance';
import {
  formatWhatsAppPhone,
  normalizeMobile10,
  sendCloudImage,
  sendCloudText,
  sendInteractiveButtons,
  sendInteractiveList,
  sendWhatsAppTemplateOrText,
} from './whatsappCloud';
import {
  getGlobalBotConfig,
  WhatsAppBotConfig,
  WhatsAppConversation,
  WhatsAppMessageLog,
  WhatsAppOrderRequest,
  WhatsAppWebhookEvent,
} from './whatsappModels';

// Lazy model lookup avoids circular dependency with server.ts
function m(name: string): mongoose.Model<any> {
  return mongoose.model(name);
}

// In-memory sliding-window rate limiter per normalized phone (max 25 msgs / 60s)
const rateBuckets = new Map<string, number[]>();
export function checkInboundRateLimit(phone: string, maxPerMin = 25): boolean {
  const now = Date.now();
  const prev = (rateBuckets.get(phone) || []).filter((ts) => now - ts < 60_000);
  if (prev.length >= maxPerMin) {
    rateBuckets.set(phone, prev);
    return false;
  }
  prev.push(now);
  rateBuckets.set(phone, prev);
  return true;
}

export async function claimEventId(
  eventId: string,
  kind: 'wamid' | 'order_idempotency',
  meta?: any
): Promise<boolean> {
  if (!eventId) return true;
  try {
    await WhatsAppWebhookEvent.create({ eventId, kind, meta: meta || null });
    return true;
  } catch (err: any) {
    if (err?.code === 11000) return false;
    console.error('[WhatsAppEngine] claimEventId warning:', err?.message);
    return true;
  }
}

function getLang(conv: any): 'en' | 'ta' {
  return conv?.language === 'ta' ? 'ta' : 'en';
}

function tr(lang: 'en' | 'ta', en: string, ta: string): string {
  return lang === 'ta' ? ta : en;
}

function effectivePrice(p: any): number {
  const dp = Number(p?.discountPrice || 0);
  const price = Number(p?.price || 0);
  return dp > 0 && dp < price ? dp : price;
}

async function getDeliveryPricingConfig(): Promise<{ deliveryCharge: number; freeDeliveryAbove: number }> {
  try {
    const [chargeDoc, freeDoc]: any[] = await Promise.all([
      m('Setting').findOne({ key: 'delivery_charge' }).lean().catch(() => null),
      m('Setting').findOne({ key: 'free_delivery_min_order' }).lean().catch(() => null),
    ]);
    const parsedCharge = Number(chargeDoc?.value);
    const parsedFree = Number(freeDoc?.value);
    return {
      deliveryCharge: Number.isFinite(parsedCharge) && parsedCharge >= 0 ? Math.round(parsedCharge) : 30,
      freeDeliveryAbove:
        freeDoc?.value !== undefined && String(freeDoc.value).trim() !== '' && Number.isFinite(parsedFree) && parsedFree >= 0
          ? Math.round(parsedFree)
          : 0,
    };
  } catch {
    return { deliveryCharge: 30, freeDeliveryAbove: 0 };
  }
}

function generateOrderId(): string {
  const ts = Date.now().toString().slice(-6);
  const rand = Math.floor(10 + Math.random() * 90);
  return `RAP${ts}${rand}`;
}

function getRazorpayClient(): Razorpay | null {
  const key_id = process.env.RAZORPAY_KEY_ID || '';
  const key_secret = process.env.RAZORPAY_SECRET_KEY || '';
  if (!key_id || !key_secret || key_id.includes('placeholder') || key_secret.includes('placeholder')) {
    return null;
  }
  return new Razorpay({ key_id, key_secret });
}

// ---------- AUTOMATIC NOTIFICATION ENGINE ----------

export async function notifyOrderCreated(order: any): Promise<void> {
  try {
    const cfg = await getGlobalBotConfig();
    if (cfg?.autoNotifyOrderCreated === false) return;

    const shopIds: string[] = Array.isArray(order.shopIds) && order.shopIds.length > 0 ? order.shopIds : ['main-shop'];
    const deliveryText =
      order.paymentMethod === 'Razorpay' && order.paymentStatus !== 'Paid'
        ? 'Awaiting Online Payment'
        : order.paymentMethod || 'Cash on Delivery';

    await sendWhatsAppTemplateOrText(
      order.customerPhone,
      'order_confirmation',
      [
        order.customerName || 'Customer',
        order.id,
        String(order.totalAmount || 0),
        deliveryText,
      ],
      { shopId: shopIds[0] }
    );

    // Notify each involved shop admin
    const ShopModel = m('Shop');
    const NotifModel = m('Notification');
    for (const sId of shopIds) {
      const shop: any = await ShopModel.findOne({ id: sId }).lean().catch(() => null);
      const shopCfg: any = await WhatsAppBotConfig.findOne({ key: `shop:${sId}` }).lean().catch(() => null);
      const shopItems = (order.items || []).filter(
        (it: any) => (it.product?.shopId || it.product?.storeId || 'main-shop') === sId
      );
      const itemSummary = shopItems
        .map((it: any) => `${it.product?.name || 'Item'} x${it.quantity}`)
        .join(', ');

      await NotifModel.create({
        title: `New Order ${order.id} (${shop?.name || sId})`,
        message: `${order.customerName} (${order.customerPhone}) placed an order for ₹${order.totalAmount}. Items: ${itemSummary || order.items?.length}`,
        type: 'success',
      }).catch(() => null);

      const adminPhone = shopCfg?.notifyPhone || shop?.whatsapp || shop?.phone || '';
      if (adminPhone) {
        const alertMsg =
          `🔔 *New Order Alert — ${shop?.name || sId}*\n\n` +
          `Order ID: *${order.id}*\n` +
          `Customer: ${order.customerName} (${order.customerPhone})\n` +
          `Items: ${itemSummary || 'See Admin Panel'}\n` +
          `Total: *₹${order.totalAmount}* (${order.paymentMethod})\n` +
          `Payment: ${order.paymentStatus}`;
        await sendCloudText(adminPhone, alertMsg, { shopId: sId, bypassConsentCheck: true });
      }
    }
  } catch (err) {
    console.error('[WhatsAppNotify] notifyOrderCreated error:', err);
  }
}

export async function notifyOrderStatusChanged(
  order: any,
  previousStatus: string,
  newStatus: string
): Promise<void> {
  try {
    if (!order || !order.customerPhone || !newStatus || previousStatus === newStatus) return;
    const cfg = await getGlobalBotConfig();
    if (cfg?.autoNotifyStatusChange === false) return;

    const shopId = order.shopIds?.[0] || 'main-shop';
    const statusHints: Record<string, string> = {
      Processing: 'Your order is confirmed and being prepared.',
      Packed: 'Your order has been packed and will be shipped soon.',
      Shipped: 'Your order has been dispatched from our Tirunelveli store.',
      'Out For Delivery': 'Our delivery partner is on the way to your Tirunelveli address.',
      'Out for Delivery': 'Our delivery partner is on the way to your Tirunelveli address.',
      Delivered: 'Your order has been delivered! Thank you for shopping with Rappani Store.',
      Cancelled: 'Your order has been cancelled. Contact support for any questions.',
      Returned: 'Your return request has been completed.',
      Refunded: 'Your refund has been processed.',
    };

    const hint = statusHints[newStatus] || 'Thank you for shopping with Rappani Store.';
    const isDeliveryStep = newStatus.toLowerCase().includes('delivery') || newStatus === 'Delivered';

    await sendWhatsAppTemplateOrText(
      order.customerPhone,
      isDeliveryStep ? 'delivery_update' : 'order_status_update',
      isDeliveryStep ? [order.id, newStatus] : [order.id, newStatus, hint],
      { shopId }
    );
  } catch (err) {
    console.error('[WhatsAppNotify] notifyOrderStatusChanged error:', err);
  }
}

export async function notifyPaymentResult(
  order: any,
  success: boolean,
  txnId?: string
): Promise<void> {
  try {
    if (!order || !order.customerPhone) return;
    const cfg = await getGlobalBotConfig();
    if (cfg?.autoNotifyPayment === false) return;

    const shopId = order.shopIds?.[0] || 'main-shop';
    if (success) {
      await sendWhatsAppTemplateOrText(
        order.customerPhone,
        'payment_success',
        [String(order.totalAmount || 0), order.id, txnId || order.razorpayPaymentId || 'Verified'],
        { shopId }
      );
    } else {
      await sendWhatsAppTemplateOrText(
        order.customerPhone,
        'payment_failed',
        [order.id],
        { shopId }
      );
    }
  } catch (err) {
    console.error('[WhatsAppNotify] notifyPaymentResult error:', err);
  }
}

export async function notifyOrderRequestUpdate(reqDoc: any): Promise<void> {
  try {
    if (!reqDoc?.customerPhone) return;
    const statusText =
      reqDoc.status === 'Approved'
        ? `Your ${reqDoc.type} request (*${reqDoc.id}*) for Order *${reqDoc.orderId}* has been *Approved*.`
        : reqDoc.status === 'Refunded'
        ? `Refund of ₹${reqDoc.refundAmount || 0} for Order *${reqDoc.orderId}* (${reqDoc.id}) has been *Processed*.`
        : `Your ${reqDoc.type} request (*${reqDoc.id}*) for Order *${reqDoc.orderId}* was *Rejected*.${
            reqDoc.adminNotes ? `\nNote: ${reqDoc.adminNotes}` : ''
          }`;
    await sendCloudText(reqDoc.customerPhone, statusText, {
      shopId: reqDoc.shopIds?.[0] || '',
    });
  } catch (err) {
    console.error('[WhatsAppNotify] notifyOrderRequestUpdate error:', err);
  }
}

export async function broadcastCouponOffer(coupon: any, limit = 50): Promise<{ sent: number; failed: number }> {
  let sent = 0;
  let failed = 0;
  try {
    const convs: any[] = await WhatsAppConversation.find({ consentOptIn: true })
      .sort({ lastMessageAt: -1 })
      .limit(limit)
      .lean();
    for (const conv of convs) {
      const res = await sendWhatsAppTemplateOrText(
        conv.phone,
        'offer_promotion',
        [coupon.code, `${coupon.discountPercent}% OFF`],
        { shopId: coupon.shopId || '' }
      );
      if (res.success) sent++;
      else failed++;
    }
  } catch (err) {
    console.error('[WhatsAppNotify] broadcastCouponOffer error:', err);
  }
  return { sent, failed };
}

// ---------- MENU & BOT INTERACTION FLOWS ----------

async function sendMainMenu(conv: any, channel: 'cloud' | 'baileys') {
  const lang = getLang(conv);
  const cfg = await getGlobalBotConfig();
  const welcome =
    lang === 'ta'
      ? cfg.welcomeMessageTa || '*ரப்பானி ஸ்டோர் (திருநெல்வேலி)* உங்களை அன்புடன் வரவேற்கிறது!\n\nஇன்று நான் உங்களுக்கு எப்படி உதவலாம்?'
      : cfg.welcomeMessageEn || 'Welcome to *Rappani Store* (Tirunelveli)!\n\nHow can I help you today?';

  conv.state = 'MAIN_MENU';
  conv.pageOffset = 0;
  await conv.save();

  const rows = [
    { id: 'MENU_1', title: tr(lang, '1. Browse Products', '1. பொருட்களை பார்க்க'), description: tr(lang, 'Shops, categories & stock', 'கடைகள் & பொருட்கள்') },
    { id: 'MENU_2', title: tr(lang, '2. Place an Order', '2. ஆர்டர் செய்ய'), description: tr(lang, 'Checkout cart or shop now', 'கூடையை ஆர்டர் செய்ய') },
    { id: 'MENU_3', title: tr(lang, '3. Track My Order', '3. ஆர்டர் நிலை'), description: tr(lang, 'Live order tracking status', 'நேரடி ஆர்டர் நிலை') },
    { id: 'MENU_4', title: tr(lang, '4. Cancel My Order', '4. ஆர்டர் ரத்து'), description: tr(lang, 'Submit cancellation request', 'ரத்து கோரிக்கை அனுப்ப') },
    { id: 'MENU_5', title: tr(lang, '5. My Previous Orders', '5. முந்தைய ஆர்டர்கள்'), description: tr(lang, 'View your recent orders', 'சமீபத்திய ஆர்டர்கள்') },
    { id: 'MENU_6', title: tr(lang, '6. Offers & Coupons', '6. சலுகை கூப்பன்கள்'), description: tr(lang, 'Active discount codes', 'தள்ளுபடி குறியீடுகள்') },
    { id: 'MENU_7', title: tr(lang, '7. Return / Refund', '7. திரும்ப / பணம்'), description: tr(lang, 'Return or refund request', 'திரும்பப்பெற விண்ணப்பிக்க') },
    { id: 'MENU_8', title: tr(lang, '8. Customer Support', '8. வாடிக்கையாளர் சேவை'), description: tr(lang, 'AI assistant or human agent', 'உதவி & மனித முகவர்') },
    { id: 'MENU_LANG', title: lang === 'ta' ? '9. Switch to English' : '9. தமிழ் (Tamil)', description: lang === 'ta' ? 'Change language to English' : 'தமிழ் மொழிக்கு மாற்ற' },
  ];

  await sendInteractiveList(
    conv.phone,
    `${welcome}\n\n${tr(
      lang,
      'Reply with option number (1-9) or tap *Main Menu* below. Ask any product/store question anytime!',
      'கீழே உள்ள பட்டியலில் தேர்ந்தெடுக்கவும் அல்லது 1-9 என அனுப்பவும்.'
    )}`,
    tr(lang, 'Main Menu', 'முதன்மை மெனு'),
    [{ title: tr(lang, 'Rappani Store Services', 'ரப்பானி ஸ்டோர் சேவைகள்'), rows }],
    {
      header: 'Rappani Store',
      footer: tr(lang, 'Tirunelveli Only Delivery • Reply STOP to opt out', 'திருநெல்வேலி மட்டும் டெலிவரி'),
      preferredChannel: channel,
    }
  );
}

async function sendShopsMenu(conv: any, channel: 'cloud' | 'baileys') {
  const lang = getLang(conv);
  const shops: any[] = await m('Shop')
    .find({ status: { $ne: 'inactive' } })
    .sort({ name: 1 })
    .lean();

  if (shops.length === 0) {
    await sendCloudText(
      conv.phone,
      tr(lang, 'No active shops are available right now.', 'தற்போது கடைகள் எதுவும் இல்லை.'),
      { preferredChannel: channel }
    );
    return sendMainMenu(conv, channel);
  }

  conv.state = 'BROWSE_SHOPS';
  await conv.save();

  await sendInteractiveList(
    conv.phone,
    tr(lang, 'Select a shop to browse its products:', 'பொருட்களை பார்க்க ஒரு கடையை தேர்ந்தெடுக்கவும்:'),
    tr(lang, 'Choose Shop', 'கடையை தேர்வு செய்'),
    [
      {
        title: tr(lang, 'Rappani Shops', 'ரப்பானி கடைகள்'),
        rows: shops.slice(0, 10).map((s, i) => {
          const st = evaluateShopOpenStatus(s);
          return {
            id: `SHOP_${s.id}`,
            title: `${i + 1}. ${s.name}`.slice(0, 24),
            description: `${st.isOpen ? `Open (${st.openingTime}-${st.closingTime})` : `Closed • Opens ${st.openingTime}`}`.slice(0, 72),
          };
        }),
      },
    ],
    {
      header: tr(lang, 'Available Shops', 'கடைகள்'),
      footer: tr(lang, 'Reply 0 for Main Menu', '0 = முதன்மை மெனு'),
      preferredChannel: channel,
    }
  );
}

async function sendCategoriesMenu(conv: any, shopId: string, channel: 'cloud' | 'baileys') {
  const lang = getLang(conv);
  const shop: any = await m('Shop').findOne({ id: shopId }).lean();
  const products: any[] = await m('Product')
    .find({
      shopId,
      isVisible: { $ne: false },
      $or: [{ stock: { $gt: 0 } }, { stock: { $exists: false } }],
    })
    .lean();

  const categories = [...new Set(products.map((p) => p.category).filter(Boolean))].sort();
  if (categories.length === 0) {
    await sendCloudText(
      conv.phone,
      tr(
        lang,
        `*${shop?.name || shopId}* currently has no in-stock products available.`,
        `*${shop?.name || shopId}* கடையில் தற்போது கையிருப்பில் பொருட்கள் இல்லை.`
      ),
      { preferredChannel: channel, shopId }
    );
    return sendShopsMenu(conv, channel);
  }

  conv.state = 'BROWSE_CATEGORIES';
  conv.selectedShopId = shopId;
  conv.pageOffset = 0;
  await conv.save();

  const rows = categories.slice(0, 9).map((cat, idx) => {
    const count = products.filter((p) => p.category === cat).length;
    return {
      id: `CAT_${idx}_${cat.slice(0, 30)}`,
      title: `${idx + 1}. ${cat}`.slice(0, 24),
      description: `${count} ${tr(lang, 'in-stock items', 'பொருட்கள் கையிருப்பில்')}`,
    };
  });
  rows.push({
    id: 'ACTION_CART',
    title: tr(lang, 'View Cart & Checkout', 'கூடை & ஆர்டர்'),
    description: `${conv.cart?.length || 0} ${tr(lang, 'items in cart', 'பொருட்கள்')}`,
  });

  await sendInteractiveList(
    conv.phone,
    tr(
      lang,
      `Showing categories in *${shop?.name || shopId}*:`,
      `*${shop?.name || shopId}* கடையின் பிரிவுகள்:`
    ),
    tr(lang, 'Browse Category', 'பிரிவை தேர்வு செய்'),
    [{ title: (shop?.name || 'Categories').slice(0, 24), rows }],
    {
      header: shop?.name || 'Categories',
      footer: tr(lang, 'Reply 0 for Main Menu • CART to checkout', '0 = முதன்மை மெனு'),
      preferredChannel: channel,
      shopId,
    }
  );
}

async function sendProductsMenu(
  conv: any,
  shopId: string,
  category: string,
  offset: number,
  channel: 'cloud' | 'baileys'
) {
  const lang = getLang(conv);
  const query: any = {
    shopId,
    isVisible: { $ne: false },
    $or: [{ stock: { $gt: 0 } }, { stock: { $exists: false } }],
  };
  if (category && category !== 'ALL') {
    query.category = category;
  }

  const allProducts: any[] = await m('Product').find(query).sort({ isFeatured: -1, name: 1 }).lean();
  if (allProducts.length === 0) {
    await sendCloudText(
      conv.phone,
      tr(lang, 'No in-stock products found in this category.', 'இந்த பிரிவில் பொருட்கள் இல்லை.'),
      { preferredChannel: channel, shopId }
    );
    return sendCategoriesMenu(conv, shopId, channel);
  }

  const pageSize = 7;
  const safeOffset = offset >= allProducts.length ? 0 : Math.max(0, offset);
  const slice = allProducts.slice(safeOffset, safeOffset + pageSize);

  conv.state = 'BROWSE_PRODUCTS';
  conv.selectedShopId = shopId;
  conv.selectedCategory = category;
  conv.pageOffset = safeOffset;
  await conv.save();

  const rows: any[] = slice.map((p, idx) => {
    const ep = effectivePrice(p);
    const stockTxt = typeof p.stock === 'number' ? `Stock: ${p.stock}` : 'In stock';
    return {
      id: `PROD_${p.id}`,
      title: `${idx + 1}. ${p.name}`.slice(0, 24),
      description: `₹${ep}${p.discountPrice && p.discountPrice < p.price ? ` (MRP ₹${p.price})` : ''} • ${stockTxt}`.slice(0, 72),
    };
  });

  if (safeOffset + pageSize < allProducts.length) {
    rows.push({
      id: 'PROD_NEXT',
      title: tr(lang, 'Next Page >>', 'அடுத்த பக்கம் >>'),
      description: `${allProducts.length - (safeOffset + pageSize)} ${tr(lang, 'more items', 'மேலும் பொருட்கள்')}`,
    });
  }
  rows.push({
    id: 'ACTION_CART',
    title: tr(lang, 'View Cart & Checkout', 'கூடை & ஆர்டர்'),
    description: `${conv.cart?.length || 0} ${tr(lang, 'items in cart', 'பொருட்கள்')}`,
  });
  rows.push({
    id: 'BACK_CATS',
    title: tr(lang, '<< Change Category', '<< பிரிவு மாற்ற'),
    description: tr(lang, 'Return to categories', 'பிரிவுகளுக்கு திரும்ப'),
  });

  await sendInteractiveList(
    conv.phone,
    tr(
      lang,
      `In-stock products in *${category}* (${safeOffset + 1}-${safeOffset + slice.length} of ${allProducts.length}):`,
      `*${category}* பிரிவில் உள்ள பொருட்கள் (${safeOffset + 1}-${safeOffset + slice.length} / ${allProducts.length}):`
    ),
    tr(lang, 'Pick Product', 'பொருள் தேர்வு'),
    [{ title: category.slice(0, 24), rows }],
    {
      header: tr(lang, 'Product Catalog', 'பொருட்கள் பட்டியல்'),
      footer: tr(lang, 'Select item to see photo & Add to Cart', 'படம் & விவரம் பார்க்க தேர்வு செய்க'),
      preferredChannel: channel,
      shopId,
    }
  );
}

async function sendProductDetail(conv: any, productId: string, channel: 'cloud' | 'baileys') {
  const lang = getLang(conv);
  const p: any = await m('Product').findOne({ id: productId }).lean();
  if (!p || p.isVisible === false || (typeof p.stock === 'number' && p.stock <= 0)) {
    await sendCloudText(
      conv.phone,
      tr(lang, 'Sorry, this product is currently out of stock or unavailable.', 'மன்னிக்கவும், இந்த பொருள் தற்போது கையிருப்பில் இல்லை.'),
      { preferredChannel: channel, shopId: conv.selectedShopId }
    );
    return sendProductsMenu(conv, conv.selectedShopId, conv.selectedCategory, conv.pageOffset, channel);
  }

  conv.state = 'PRODUCT_DETAIL';
  conv.selectedProductId = p.id;
  conv.selectedShopId = p.shopId || conv.selectedShopId;
  await conv.save();

  const ep = effectivePrice(p);
  const priceLine =
    p.discountPrice && p.discountPrice < p.price
      ? `*₹${ep}* ~~₹${p.price}~~ (${Math.round(((p.price - ep) / p.price) * 100)}% OFF)`
      : `*₹${ep}*`;

  const caption =
    `*${p.name}*\n` +
    `${priceLine}\n` +
    `${tr(lang, 'Category', 'பிரிவு')}: ${p.category}\n` +
    `${tr(lang, 'Available Stock', 'கையிருப்பு')}: ${typeof p.stock === 'number' ? p.stock : 'Available'}\n` +
    (p.description ? `\n${String(p.description).slice(0, 220)}` : '') +
    `\n\n${tr(lang, 'Reply with quantity (e.g. 1, 2, 3) or use buttons below:', 'தேவையான அளவு (1, 2, 3) அனுப்பவும் அல்லது கீழே அழுத்தவும்:')}`;

  await sendCloudImage(conv.phone, p.image, caption, {
    preferredChannel: channel,
    shopId: p.shopId,
  });

  await sendInteractiveButtons(
    conv.phone,
    tr(lang, `Add *${p.name}* to your cart?`, `*${p.name}* கூடையி்ல் சேர்க்கவா?`),
    [
      { id: `ADDQTY_${p.id}_1`, title: tr(lang, '+ Add 1 to Cart', '+ 1 சேர்க்க') },
      { id: `ADDQTY_${p.id}_2`, title: tr(lang, '+ Add 2 to Cart', '+ 2 சேர்க்க') },
      { id: 'ACTION_CART', title: tr(lang, 'View Cart', 'கூடை பார்க்க') },
    ],
    { preferredChannel: channel, shopId: p.shopId }
  );
}

async function checkCartTimingForWhatsApp(
  cartItems: Array<{ productId?: string; shopId?: string; name?: string }>
): Promise<{ allowed: boolean; reason: string }> {
  const shopIds = [...new Set(cartItems.map((c) => c.shopId || 'main-shop').filter(Boolean))];
  const productIds = cartItems.map((c) => c.productId).filter(Boolean);
  const [shops, products]: any[] = await Promise.all([
    m('Shop').find({ id: { $in: [...shopIds, 'main-shop'] } }).lean(),
    m('Product').find({ id: { $in: productIds } }).lean(),
  ]);
  const shopMap = new Map<string, any>(shops.map((s: any) => [s.id, s]));
  const prodMap = new Map<string, any>(products.map((p: any) => [p.id, p]));
  const now = new Date();
  for (const item of cartItems) {
    const prod = item.productId ? prodMap.get(item.productId) : null;
    const sid = prod?.shopId || item.shopId || 'main-shop';
    const shop = shopMap.get(sid) || shopMap.get('main-shop');
    const chk = evaluateProductOrderability(prod || { name: item.name }, shop, now);
    if (!chk.allowed) return { allowed: false, reason: chk.reason };
  }
  return { allowed: true, reason: '' };
}

async function addProductToCart(conv: any, productId: string, qty: number, channel: 'cloud' | 'baileys') {
  const lang = getLang(conv);
  const p: any = await m('Product').findOne({ id: productId }).lean();
  if (!p || p.isVisible === false) {
    await sendCloudText(conv.phone, tr(lang, 'Product not found.', 'பொருள் கிடைக்கவில்லை.'), { preferredChannel: channel });
    return;
  }

  const timingCheck = await checkCartTimingForWhatsApp([{ productId: p.id, shopId: p.shopId || 'main-shop', name: p.name }]);
  if (!timingCheck.allowed) {
    await sendCloudText(
      conv.phone,
      tr(
        lang,
        `⏰ ${timingCheck.reason}`,
        `⏰ ${timingCheck.reason} (கடை திறந்திருக்கும் நேரத்தில் மட்டுமே ஆர்டர் செய்ய முடியும்.)`
      ),
      { preferredChannel: channel, shopId: p.shopId }
    );
    return;
  }

  const avail = typeof p.stock === 'number' ? p.stock : 999;
  const existingIdx = (conv.cart || []).findIndex((c: any) => c.productId === p.id);
  const existingQty = existingIdx >= 0 ? conv.cart[existingIdx].quantity : 0;

  if (avail <= 0 || existingQty + qty > avail) {
    await sendCloudText(
      conv.phone,
      tr(
        lang,
        `Only ${avail} unit(s) of *${p.name}* are currently in stock.`,
        `*${p.name}* தற்போது ${avail} மட்டுமே கையிருப்பில் உள்ளது.`
      ),
      { preferredChannel: channel, shopId: p.shopId }
    );
    return;
  }

  // Enforce single-shop cart clarity if browsing a shop
  const shopMismatch = (conv.cart || []).some((c: any) => c.shopId && c.shopId !== p.shopId);
  if (shopMismatch) {
    conv.cart = []; // Reset previous shop cart safely after switching shop
    await sendCloudText(
      conv.phone,
      tr(
        lang,
        'Started a fresh cart for this shop so your order stays shop-specific.',
        'இந்த கடைக்காக புதிய கூடை தொடங்கப்பட்டது.'
      ),
      { preferredChannel: channel, shopId: p.shopId }
    );
  }

  const ep = effectivePrice(p);
  if (existingIdx >= 0 && !shopMismatch) {
    conv.cart[existingIdx].quantity += qty;
    conv.cart[existingIdx].effectivePrice = ep;
  } else {
    conv.cart.push({
      productId: p.id,
      name: p.name,
      price: p.price,
      effectivePrice: ep,
      quantity: qty,
      shopId: p.shopId || 'main-shop',
      image: p.image,
    });
  }
  conv.assignedShopId = p.shopId || conv.assignedShopId;
  await conv.save();

  await sendCartSummary(conv, channel, tr(lang, `Added ${qty} x *${p.name}* to cart!`, `${qty} x *${p.name}* கூடையில் சேர்க்கப்பட்டது!`));
}

async function computeCartTotals(conv: any) {
  const deliveryMethod = conv.draftOrder?.deliveryMethod || 'Home Delivery';
  const pricing = await getDeliveryPricingConfig();
  const subtotal = (conv.cart || []).reduce(
    (sum: number, item: any) => sum + Number(item.effectivePrice || 0) * Number(item.quantity || 1),
    0
  );

  let discount = 0;
  let validCouponCode = '';
  if (conv.couponCode && subtotal > 0) {
    const c: any = await m('Coupon')
      .findOne({ code: conv.couponCode.toUpperCase(), isActive: true })
      .lean();
    if (
      c &&
      (!c.expiryTime || new Date(c.expiryTime) > new Date()) &&
      (!c.maxUses || c.usedCount < c.maxUses) &&
      (!c.minOrderValue || subtotal >= c.minOrderValue)
    ) {
      validCouponCode = c.code;
      discount = Math.round((subtotal * c.discountPercent) / 100);
      if (c.maxDiscount && c.maxDiscount > 0) {
        discount = Math.min(discount, c.maxDiscount);
      }
    }
  }

  const deliveryCharge = computeEffectiveDeliveryFee({
    orderAmount: subtotal,
    baseDeliveryCharge: pricing.deliveryCharge,
    freeDeliveryAbove: pricing.freeDeliveryAbove,
    deliveryMethod,
  });
  const total = Math.max(0, subtotal - discount + deliveryCharge);
  return { subtotal, discount, validCouponCode, deliveryCharge, total };
}

async function sendCartSummary(conv: any, channel: 'cloud' | 'baileys', banner?: string) {
  const lang = getLang(conv);
  if (!conv.cart || conv.cart.length === 0) {
    conv.state = 'CART_VIEW';
    await conv.save();
    await sendInteractiveButtons(
      conv.phone,
      `${banner ? `${banner}\n\n` : ''}${tr(lang, 'Your shopping cart is empty.', 'உங்கள் கூடை காலியாக உள்ளது.')}`,
      [
        { id: 'MENU_1', title: tr(lang, 'Browse Products', 'பொருட்கள் பார்க்க') },
        { id: 'MENU_0', title: tr(lang, 'Main Menu', 'முதன்மை மெனு') },
      ],
      { preferredChannel: channel }
    );
    return;
  }

  const { subtotal, discount, validCouponCode, deliveryCharge, total } = await computeCartTotals(conv);
  const lines = (conv.cart || []).map(
    (c: any, idx: number) =>
      `${idx + 1}. ${c.name} x${c.quantity} = ₹${Number(c.effectivePrice) * Number(c.quantity)}`
  );

  const summary =
    `${banner ? `${banner}\n\n` : ''}🛒 *${tr(lang, 'Your Cart', 'உங்கள் கூடை')}*\n` +
    lines.join('\n') +
    `\n\n${tr(lang, 'Subtotal', 'பொருள் கூட்டுத்தொகை')}: ₹${subtotal}` +
    (discount > 0 ? `\n${tr(lang, 'Coupon Discount', 'கூப்பன் தள்ளுபடி')} (${validCouponCode}): -₹${discount}` : '') +
    `\n${tr(lang, 'Delivery Charge (Once per order)', 'டெலிவரி கட்டணம் (ஆர்டருக்கு ஒருமுறை)')}: ₹${deliveryCharge}` +
    `\n*${tr(lang, 'Estimated Total', 'மொத்தத் தொகை')}: ₹${total}*`;

  conv.state = 'CART_VIEW';
  await conv.save();

  await sendInteractiveButtons(
    conv.phone,
    summary,
    [
      { id: 'CHECKOUT_START', title: tr(lang, 'Proceed to Order', 'ஆர்டர் செய்ய') },
      { id: 'MENU_1', title: tr(lang, 'Add More Items', 'மேலும் சேர்க்க') },
      { id: 'CART_CLEAR', title: tr(lang, 'Clear Cart', 'கூடையை காலி செய்') },
    ],
    {
      footer: tr(lang, 'Have a coupon? Reply: COUPON CODE', 'கூப்பன் இருந்தால்: COUPON குறியீடு அனுப்பவும்'),
      preferredChannel: channel,
      shopId: conv.selectedShopId,
    }
  );
}

async function startCheckoutFlow(conv: any, channel: 'cloud' | 'baileys') {
  const lang = getLang(conv);
  if (!conv.cart || conv.cart.length === 0) {
    await sendCloudText(
      conv.phone,
      tr(lang, 'Your cart is empty! Let us pick a shop first to add items.', 'உங்கள் கூடை காலியாக உள்ளது! முதலில் ஒரு கடையை தேர்வு செய்யவும்.'),
      { preferredChannel: channel }
    );
    return sendShopsMenu(conv, channel);
  }

  const timing = await checkCartTimingForWhatsApp(conv.cart);
  if (!timing.allowed) {
    await sendCloudText(
      conv.phone,
      tr(
        lang,
        `⏰ ${timing.reason}`,
        `⏰ ${timing.reason} (கடை திறந்திருக்கும் நேரத்தில் மட்டுமே ஆர்டர் செய்ய முடியும்.)`
      ),
      { preferredChannel: channel, shopId: conv.selectedShopId }
    );
    return;
  }

  conv.state = 'CHECKOUT_NAME';
  conv.draftOrder = conv.draftOrder || {};
  conv.draftOrder.idempotencyKey = `wa_${conv.phone}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  await conv.save();

  const knownName = conv.customerName ? ` (${conv.customerName})` : '';
  await sendCloudText(
    conv.phone,
    tr(
      lang,
      `Step 1/5: Please enter the *Customer Full Name* for this order${knownName}${
        conv.customerName ? '\n(Or reply *SAME* to use ' + conv.customerName + ')' : ''
      }:`,
      `படி 1/5: ஆர்டருக்கான *முழு பெயரை* அனுப்பவும்${conv.customerName ? ' (அல்லது *SAME*)' : ''}:`
    ),
    { preferredChannel: channel, shopId: conv.selectedShopId }
  );
}

async function showCheckoutOrderSummary(conv: any, channel: 'cloud' | 'baileys') {
  const lang = getLang(conv);
  const shopId = conv.cart?.[0]?.shopId || conv.selectedShopId || 'main-shop';
  const shop: any = await m('Shop').findOne({ id: shopId }).lean();
  const { subtotal, discount, validCouponCode, deliveryCharge, total } = await computeCartTotals(conv);

  const itemsList = (conv.cart || [])
    .map((c: any) => `• ${c.name} x${c.quantity} — ₹${Number(c.effectivePrice) * Number(c.quantity)}`)
    .join('\n');

  const d = conv.draftOrder || {};
  const addressSummary =
    d.deliveryMethod === 'Store Pickup'
      ? 'Store Pickup (Tirunelveli)'
      : `${d.address}, Tirunelveli - ${d.pincode}`;

  const summary =
    `📋 *${tr(lang, 'FINAL ORDER SUMMARY', 'இறுதி ஆர்டர் விவரம்')}*\n\n` +
    `🏪 ${tr(lang, 'Shop', 'கடை')}: *${shop?.name || shopId}*\n` +
    `👤 ${tr(lang, 'Name', 'பெயர்')}: ${d.customerName}\n` +
    `📞 ${tr(lang, 'Mobile', 'மொபைல்')}: ${normalizeMobile10(conv.phone)}\n` +
    `🚚 ${tr(lang, 'Delivery', 'டெலிவரி')}: ${d.deliveryMethod}\n` +
    `📍 ${tr(lang, 'Address', 'முகவரி')}: ${addressSummary}\n` +
    (d.instructions ? `📝 ${tr(lang, 'Notes', 'குறிப்பு')}: ${d.instructions}\n` : '') +
    `💳 ${tr(lang, 'Payment', 'பணம்')}: ${d.paymentMethod}\n\n` +
    `*${tr(lang, 'Items', 'பொருட்கள்')}:*\n${itemsList}\n\n` +
    `${tr(lang, 'Subtotal', 'பொருள் கூட்டு')}: ₹${subtotal}\n` +
    (discount > 0 ? `${tr(lang, 'Discount', 'தள்ளுபடி')} (${validCouponCode}): -₹${discount}\n` : '') +
    `${tr(lang, 'Delivery Charge (once per order)', 'டெலிவரி கட்டணம்')}: ₹${deliveryCharge}\n` +
    `💰 *${tr(lang, 'Final Payable Amount', 'மொத்தத் தொகை')}: ₹${total}*`;

  conv.state = 'CHECKOUT_CONFIRM';
  await conv.save();

  await sendInteractiveButtons(
    conv.phone,
    summary,
    [
      { id: 'CONFIRM_ORDER', title: tr(lang, 'Confirm Order', 'ஆர்டரை உறுதி செய்') },
      { id: 'CANCEL_CHECKOUT', title: tr(lang, 'Cancel', 'ரத்து செய்') },
    ],
    { preferredChannel: channel, shopId }
  );
}

async function finalizeWhatsAppOrder(conv: any, channel: 'cloud' | 'baileys') {
  const lang = getLang(conv);
  const d = conv.draftOrder || {};
  const idempKey = d.idempotencyKey || `wa_${conv.phone}_${Date.now()}`;

  const firstAttempt = await claimEventId(`order:${idempKey}`, 'order_idempotency', {
    phone: conv.phone,
  });
  if (!firstAttempt) {
    await sendCloudText(
      conv.phone,
      tr(
        lang,
        'Your order confirmation was already received! Please check *Track My Order* so duplicate orders are not created.',
        'உங்கள் ஆர்டர் ஏற்கனவே பதிவு செய்யப்பட்டுள்ளது! *ஆர்டர் நிலை* பகுதியில் பார்க்கவும்.'
      ),
      { preferredChannel: channel }
    );
    return;
  }

  const cartItems: any[] = conv.cart || [];
  if (cartItems.length === 0) {
    await sendCloudText(conv.phone, tr(lang, 'Your cart is empty.', 'உங்கள் கூடை காலியாக உள்ளது.'), {
      preferredChannel: channel,
    });
    return sendMainMenu(conv, channel);
  }

  // Re-validate Tirunelveli address strictly for Home Delivery
  const deliveryMethodCode = d.deliveryMethod === 'Store Pickup' ? 'pickup' : 'home';
  const shippingAddr =
    deliveryMethodCode === 'home'
      ? {
          fullName: d.customerName,
          mobile: normalizeMobile10(conv.phone),
          houseNo: d.address,
          street: d.address,
          city: 'Tirunelveli',
          district: 'Tirunelveli',
          state: 'Tamil Nadu',
          country: 'India',
          pincode: d.pincode,
          instructions: d.instructions || '',
        }
      : {
          fullName: d.customerName,
          mobile: normalizeMobile10(conv.phone),
          addressType: 'Store Pickup',
          instructions: d.instructions || '',
        };

  if (deliveryMethodCode === 'home') {
    const check = validateTirunelveliShippingAddress(shippingAddr, 'home');
    if (!check.valid) {
      await sendCloudText(
        conv.phone,
        check.reason || 'Delivery is available strictly inside Tirunelveli (627xxx).',
        { preferredChannel: channel }
      );
      conv.state = 'CHECKOUT_PINCODE';
      await conv.save();
      return;
    }
  }

  // Enforce Shop & Product Open/Closing timings before stock deduction or payment
  const finalTiming = await checkCartTimingForWhatsApp(cartItems);
  if (!finalTiming.allowed) {
    await sendCloudText(
      conv.phone,
      tr(
        lang,
        `⏰ Cannot place order right now: ${finalTiming.reason}`,
        `⏰ தற்போது ஆர்டர் செய்ய முடியாது: ${finalTiming.reason}`
      ),
      { preferredChannel: channel }
    );
    return sendMainMenu(conv, channel);
  }

  // Atomic stock deduction with rollback if any SKU fails
  const ProductModel = m('Product');
  const deducted: Array<{ id: string; qty: number }> = [];
  const orderItemsFormatted: any[] = [];

  for (const item of cartItems) {
    const updatedProduct: any = await ProductModel.findOneAndUpdate(
      {
        id: item.productId,
        isVisible: { $ne: false },
        $or: [{ stock: { $gte: item.quantity } }, { stock: { $exists: false } }],
      },
      { $inc: { stock: -item.quantity } },
      { new: true }
    ).lean();

    if (!updatedProduct) {
      // Roll back already deducted products safely
      for (const prev of deducted) {
        await ProductModel.updateOne({ id: prev.id }, { $inc: { stock: prev.qty } });
      }
      await sendCloudText(
        conv.phone,
        tr(
          lang,
          `Sorry, *${item.name}* went out of stock just now. Please update your cart.`,
          `மன்னிக்கவும், *${item.name}* தற்போது கையிருப்பில் இல்லை. உங்கள் கூடையை மாற்றவும்.`
        ),
        { preferredChannel: channel }
      );
      return sendCartSummary(conv, channel);
    }

    deducted.push({ id: item.productId, qty: item.quantity });
    orderItemsFormatted.push({
      product: updatedProduct,
      quantity: item.quantity,
    });
  }

  const { discount, validCouponCode, deliveryCharge, total } = await computeCartTotals(conv);
  const shopIds = [...new Set(orderItemsFormatted.map((i) => i.product.shopId || 'main-shop'))];
  const orderId = generateOrderId();
  const phone10 = normalizeMobile10(conv.phone);
  const paymentMethod = d.paymentMethod === 'Online Payment' ? 'Razorpay' : 'Cash on Delivery';

  // Ensure customer user record exists
  await m('User').updateOne(
    { phone: phone10 },
    {
      $setOnInsert: {
        name: d.customerName || conv.customerName || 'WhatsApp Customer',
        phone: phone10,
        role: 'customer',
        status: 'Active',
      },
    },
    { upsert: true }
  );

  let razorpayOrderId: string | null = null;
  let paymentUrl = '';
  if (paymentMethod === 'Razorpay') {
    const rzp = getRazorpayClient();
    if (rzp) {
      try {
        const pl: any = await (rzp as any).paymentLink.create({
          amount: Math.round(total * 100),
          currency: 'INR',
          description: `Rappani Store Order ${orderId}`,
          customer: {
            name: d.customerName,
            contact: `+91${phone10}`,
          },
          notify: { sms: false, email: false },
          reference_id: orderId,
        });
        paymentUrl = pl?.short_url || '';
        razorpayOrderId = pl?.order_id || pl?.id || null;
      } catch {
        try {
          const rzpOrd: any = await rzp.orders.create({
            amount: Math.round(total * 100),
            currency: 'INR',
            receipt: orderId,
          });
          razorpayOrderId = rzpOrd?.id || null;
        } catch (err) {
          console.error('[WhatsAppOrder] Razorpay order creation failed:', err);
        }
      }
    }
  }

  const createdOrder = await m('Order').create({
    id: orderId,
    shopIds,
    customerName: d.customerName,
    customerPhone: phone10,
    shippingAddress: { ...shippingAddr, deliveryCharge },
    items: orderItemsFormatted,
    totalAmount: total,
    paymentMethod,
    couponCode: validCouponCode || null,
    discountAmount: discount,
    status: 'Pending',
    trackingStatus: 'Processing',
    paymentStatus: 'Pending',
    razorpayOrderId,
    timeline: [{ status: 'Order Placed via WhatsApp', date: new Date() }],
    createdAt: new Date(),
  });

  if (validCouponCode) {
    await m('Coupon').updateOne({ code: validCouponCode }, { $inc: { usedCount: 1 } });
  }

  conv.customerName = d.customerName || conv.customerName;
  conv.cart = [];
  conv.couponCode = '';
  conv.state = 'MAIN_MENU';
  conv.draftOrder = {
    customerName: conv.customerName,
    deliveryMethod: 'Home Delivery',
    address: '',
    pincode: '',
    instructions: '',
    paymentMethod: 'Cash on Delivery',
    idempotencyKey: '',
    awaitingPaymentOrderId: paymentMethod === 'Razorpay' ? orderId : '',
  };
  await conv.save();

  if (paymentMethod === 'Razorpay') {
    const rzpMsg = paymentUrl
      ? tr(
          lang,
          `Your Order *${orderId}* (₹${total}) is created!\n\nComplete your Razorpay online payment securely using this link:\n${paymentUrl}\n\nWe will notify you immediately once payment succeeds.`,
          `உங்கள் ஆர்டர் *${orderId}* (₹${total}) உருவாக்கப்பட்டது!\n\nஆன்லைன் பணம் செலுத்த இந்த Razorpay இணைப்பை பயன்படுத்தவும்:\n${paymentUrl}`
        )
      : tr(
          lang,
          `Your Order *${orderId}* (₹${total}) is created (Razorpay Pending).\nPlease note: online payment link could not be generated automatically because live Razorpay keys are not configured. You can pay on delivery or visit https://www.rappanistore.com to complete payment.`,
          `உங்கள் ஆர்டர் *${orderId}* (₹${total}) உருவாக்கப்பட்டது. ஆன்லைன் கட்டண இணைப்பு இப்போது கிடைக்கவில்லை — டெலிவரியின் போது பணம் செலுத்தலாம்.`
        );
    await sendCloudText(conv.phone, rzpMsg, { preferredChannel: channel, shopId: shopIds[0] });
  }

  await notifyOrderCreated(createdOrder);
}

// ---------- TRACKING / PREVIOUS ORDERS / OFFERS / CANCELLATION / RETURNS ----------

async function findVerifiedCustomerOrder(conv: any, orderIdInput: string) {
  const cleanId = String(orderIdInput || '').trim().replace(/^#/, '');
  const phone10 = normalizeMobile10(conv.phone);
  const order: any = await m('Order').findOne({
    id: { $regex: new RegExp(`^${cleanId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
  }).lean();
  if (!order) return { found: false, authorized: false, order: null };
  const orderPhone10 = normalizeMobile10(order.customerPhone);
  const authorized = Boolean(phone10 && orderPhone10 && phone10 === orderPhone10);
  return { found: true, authorized, order };
}

async function handleTrackOrderLookup(conv: any, orderIdInput: string, channel: 'cloud' | 'baileys') {
  const lang = getLang(conv);
  const { found, authorized, order } = await findVerifiedCustomerOrder(conv, orderIdInput);
  if (!found) {
    await sendCloudText(
      conv.phone,
      tr(
        lang,
        `No order found with ID *${orderIdInput}*. Please check the Order ID and reply again, or reply *0* for Main Menu.`,
        `*${orderIdInput}* என்ற ஆர்டர் காணப்படவில்லை. சரியான ஆர்டர் எண்ணை அனுப்பவும் (அல்லது 0 = மெனு).`
      ),
      { preferredChannel: channel }
    );
    return;
  }
  if (!authorized) {
    await sendCloudText(
      conv.phone,
      tr(
        lang,
        `🔒 Identity verification failed: Order *${order.id}* belongs to a different registered mobile number. Please message from the order's mobile number.`,
        `🔒 அடையாள சரிபார்ப்பு தோல்வி: ஆர்டர் *${order.id}* வேறு மொபைல் எண்ணுடன் இணைக்கப்பட்டுள்ளது.`
      ),
      { preferredChannel: channel }
    );
    return sendMainMenu(conv, channel);
  }

  conv.state = 'MAIN_MENU';
  await conv.save();

  const itemsText = (order.items || [])
    .map((it: any) => `• ${it.product?.name || 'Item'} x${it.quantity}`)
    .join('\n');

  const msg =
    `📦 *${tr(lang, 'Order Tracking', 'ஆர்டர் நிலை')} — ${order.id}*\n\n` +
    `${tr(lang, 'Status', 'நிலை')}: *${order.trackingStatus || order.status}*\n` +
    `${tr(lang, 'Order State', 'ஆர்டர் நிலை')}: ${order.status}\n` +
    `${tr(lang, 'Payment', 'பணம்')}: ${order.paymentMethod} (${order.paymentStatus})\n` +
    `${tr(lang, 'Total', 'மொத்தம்')}: ₹${order.totalAmount}\n\n` +
    `*${tr(lang, 'Items', 'பொருட்கள்')}:*\n${itemsText}`;

  await sendInteractiveButtons(
    conv.phone,
    msg,
    [
      { id: 'MENU_0', title: tr(lang, 'Main Menu', 'முதன்மை மெனு') },
      { id: 'MENU_8', title: tr(lang, 'Need Help', 'உதவி தேவை') },
    ],
    { preferredChannel: channel, shopId: order.shopIds?.[0] }
  );
}

async function handlePreviousOrders(conv: any, channel: 'cloud' | 'baileys') {
  const lang = getLang(conv);
  const phone10 = normalizeMobile10(conv.phone);
  const orders: any[] = await m('Order')
    .find({
      customerPhone: { $regex: new RegExp(`${phone10}$`) },
    })
    .sort({ createdAt: -1 })
    .limit(5)
    .lean();

  if (orders.length === 0) {
    await sendCloudText(
      conv.phone,
      tr(
        lang,
        'No previous orders were found for your mobile number yet.',
        'உங்கள் மொபைல் எண்ணில் முந்தைய ஆர்டர்கள் எதுவும் இல்லை.'
      ),
      { preferredChannel: channel }
    );
    return sendMainMenu(conv, channel);
  }

  const lines = orders.map(
    (o, i) =>
      `${i + 1}. *${o.id}* — ₹${o.totalAmount} • *${o.trackingStatus || o.status}* (${new Date(
        o.createdAt
      ).toLocaleDateString('en-IN')})`
  );

  await sendCloudText(
    conv.phone,
    `🧾 *${tr(lang, 'Your Recent Orders', 'உங்கள் சமீபத்திய ஆர்டர்கள்')}*\n\n${lines.join('\n')}\n\n${tr(
      lang,
      'Reply *3* to track any Order ID in detail or *0* for Main Menu.',
      'விரிவாக பார்க்க *3* அல்லது முதன்மை மெனுவிற்கு *0* அனுப்பவும்.'
    )}`,
    { preferredChannel: channel }
  );
}

async function handleOffersAndCoupons(conv: any, channel: 'cloud' | 'baileys') {
  const lang = getLang(conv);
  const now = new Date();
  const coupons: any[] = await m('Coupon')
    .find({
      isActive: true,
      $or: [{ expiryTime: null }, { expiryTime: { $gt: now } }],
    })
    .sort({ createdAt: -1 })
    .limit(8)
    .lean();

  if (coupons.length === 0) {
    await sendCloudText(
      conv.phone,
      tr(lang, 'No active coupons are running right now. Check back soon!', 'தற்போது கூப்பன் சலுகைகள் இல்லை.'),
      { preferredChannel: channel }
    );
    return sendMainMenu(conv, channel);
  }

  const lines = coupons.map((c) => {
    const minStr = c.minOrderValue > 0 ? ` (Min order ₹${c.minOrderValue})` : '';
    return `🏷️ Code: *${c.code}* — *${c.discountPercent}% OFF*${minStr}${
      c.offerTitle ? `\n   ${c.offerTitle}` : ''
    }`;
  });

  await sendCloudText(
    conv.phone,
    `🎉 *${tr(lang, 'Active Offers & Coupons', 'நடப்பு சலுகைகள் & கூப்பன்கள்')}*\n\n${lines.join(
      '\n\n'
    )}\n\n${tr(
      lang,
      'To apply a coupon in WhatsApp Cart, reply: *COUPON CODE* (example: `COUPON SAVE10`).',
      'கூடையில் கூப்பன் பயன்படுத்த *COUPON குறியீடு* என அனுப்பவும்.'
    )}`,
    { preferredChannel: channel }
  );
}

async function createOrderRequestRecord(
  conv: any,
  order: any,
  type: 'cancel' | 'return' | 'refund',
  reason: string,
  channel: 'cloud' | 'baileys'
) {
  const lang = getLang(conv);
  const reqId = `REQ${Date.now().toString().slice(-6)}`;
  const paymentVerified =
    order.paymentMethod === 'Razorpay'
      ? order.paymentStatus === 'Paid' && Boolean(order.razorpayPaymentId)
      : false;

  const doc = await WhatsAppOrderRequest.create({
    id: reqId,
    orderId: order.id,
    customerPhone: normalizeMobile10(conv.phone),
    customerName: order.customerName,
    shopIds: order.shopIds || ['main-shop'],
    type,
    reason,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    paymentId: order.razorpayPaymentId || '',
    paymentVerified,
    refundAmount: paymentVerified ? Number(order.totalAmount || 0) : 0,
    status: 'Pending',
  });

  // Notify admin dashboard + shop admin WhatsApp
  const shopId = order.shopIds?.[0] || 'main-shop';
  await m('Notification').create({
    title: `${type.toUpperCase()} Request ${reqId} (Order ${order.id})`,
    message: `${order.customerName} requested ${type} for Order ${order.id}. Reason: ${reason}`,
    type: 'warning',
  }).catch(() => null);

  const shop: any = await m('Shop').findOne({ id: shopId }).lean().catch(() => null);
  const shopCfg: any = await WhatsAppBotConfig.findOne({ key: `shop:${shopId}` }).lean().catch(() => null);
  const adminPhone = shopCfg?.notifyPhone || shop?.whatsapp || shop?.phone || '';
  if (adminPhone) {
    await sendCloudText(
      adminPhone,
      `⚠️ *${type.toUpperCase()} Request (${reqId})*\nOrder: *${order.id}* (₹${order.totalAmount})\nCustomer: ${order.customerName} (${order.customerPhone})\nReason: ${reason}\n\nPlease review & approve/reject in Admin Panel.`,
      { shopId, bypassConsentCheck: true }
    );
  }

  conv.state = 'MAIN_MENU';
  conv.pendingRequest = { orderId: '', type: 'cancel', reason: '' };
  await conv.save();

  await sendCloudText(
    conv.phone,
    tr(
      lang,
      `✅ Your *${type}* request (*${reqId}*) for Order *${order.id}* has been submitted for admin review.\n${
        type === 'refund' && !paymentVerified
          ? 'Note: Refunds require verified online payment confirmation and admin approval.\n'
          : ''
      }We will notify you here once processed.`,
      `✅ ஆர்டர் *${order.id}*-க்கான உங்கள் *${type}* கோரிக்கை (*${reqId}*) நிர்வாகத்தின் பரிசீலனைக்கு அனுப்பப்பட்டுள்ளது.`
    ),
    { preferredChannel: channel, shopId }
  );
  return doc;
}

// ---------- DATABASE-GROUNDED GEMINI AI ASSISTANT ----------

async function buildGroundedStoreContext(conv: any, userMessage: string) {
  const pricing = await getDeliveryPricingConfig();
  const shops: any[] = await m('Shop')
    .find({ status: { $ne: 'inactive' } })
    .select('id name location openingTime closingTime isOpen phone')
    .lean();

  const words = userMessage
    .split(/\s+/)
    .map((w) => w.replace(/[^a-zA-Z0-9\u0B80-\u0BFF]/g, ''))
    .filter((w) => w.length >= 2)
    .slice(0, 5);

  const productFilter: any = {
    isVisible: { $ne: false },
    $or: [{ stock: { $gt: 0 } }, { stock: { $exists: false } }],
  };
  if (words.length > 0) {
    const regexes = words.map((w) => new RegExp(w, 'i'));
    productFilter.$and = [
      {
        $or: [
          { name: { $in: regexes } },
          { category: { $in: regexes } },
          { brand: { $in: regexes } },
          { description: { $in: regexes } },
        ],
      },
    ];
  }

  const matchedProducts: any[] = await m('Product')
    .find(productFilter)
    .limit(15)
    .select('id name price discountPrice stock category shopId')
    .lean();

  const coupons: any[] = await m('Coupon')
    .find({ isActive: true })
    .limit(6)
    .select('code discountPercent minOrderValue offerTitle')
    .lean();

  const phone10 = normalizeMobile10(conv.phone);
  const myOrders: any[] = phone10
    ? await m('Order')
        .find({ customerPhone: { $regex: new RegExp(`${phone10}$`) } })
        .sort({ createdAt: -1 })
        .limit(3)
        .select('id totalAmount status trackingStatus paymentMethod paymentStatus createdAt')
        .lean()
    : [];

  return {
    storeName: 'Rappani Store',
    deliveryArea: 'Tirunelveli District only (627xxx pincodes) or Store Pickup',
    deliveryChargeOncePerOrderINR: pricing.deliveryCharge,
    freeDeliveryAboveINR: pricing.freeDeliveryAbove,
    shops: shops.map((s) => {
      const st = evaluateShopOpenStatus(s);
      return {
        name: s.name,
        location: s.location,
        hours: `${st.openingTime} - ${st.closingTime}`,
        isOpen: st.isOpen,
      };
    }),
    matchingInStockProducts: matchedProducts.map((p) => ({
      name: p.name,
      category: p.category,
      priceINR: effectivePrice(p),
      mrpINR: p.price,
      stock: p.stock,
      shopId: p.shopId,
    })),
    activeCoupons: coupons,
    verifiedCustomerRecentOrders: myOrders,
  };
}

async function handleAiOrSupport(conv: any, text: string, channel: 'cloud' | 'baileys') {
  const lang = getLang(conv);
  const cfg = await getGlobalBotConfig();
  const lower = text.toLowerCase();

  const wantsHuman =
    lower.includes('human') ||
    lower.includes('agent') ||
    lower.includes('representative') ||
    lower.includes('staff') ||
    lower.includes('talk to owner') ||
    text.includes('மனிதர்');

  if (wantsHuman) {
    conv.humanTakeover = true;
    conv.state = 'HUMAN_SUPPORT';
    await conv.save();

    await m('Notification').create({
      title: `WhatsApp Human Support Requested`,
      message: `Customer ${conv.customerName || conv.phone} requested a human agent on WhatsApp.`,
      type: 'warning',
    }).catch(() => null);

    await sendCloudText(
      conv.phone,
      tr(
        lang,
        '👩‍💼 You are now connected to *Rappani Store Customer Support*. Our team has been notified and will reply here shortly.\n\n(Reply *BOT* or *MENU* anytime to return to the automated menu.)',
        '👩‍💼 நீங்கள் இப்போது *ரப்பானி ஸ்டோர் வாடிக்கையாளர் சேவையுடன்* இணைக்கப்பட்டுள்ளீர்கள். எங்கள் குழு விரைவில் பதிலளிக்கும்.\n\n(மெனுவிற்கு *MENU* என அனுப்பவும்.)'
      ),
      { preferredChannel: channel, shopId: conv.assignedShopId || conv.selectedShopId }
    );
    return;
  }

  const context = await buildGroundedStoreContext(conv, text);
  const geminiKey = (process.env.GEMINI_API_KEY || '').trim();

  if (cfg.aiEnabled !== false && geminiKey) {
    try {
      const prompt =
        `${cfg.aiSystemPrompt || ''}\n` +
        `Customer language preference: ${lang === 'ta' ? 'Tamil' : 'English'}.\n` +
        `STRICT RULES: Use ONLY facts in GROUNDED_STORE_DATA JSON below. Never guess prices or stock. Keep answer under 700 characters and polite.\n\n` +
        `GROUNDED_STORE_DATA:\n${JSON.stringify(context)}\n\n` +
        `Customer Message: ${text}`;

      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
          geminiKey
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
          }),
        }
      );
      if (resp.ok) {
        const data: any = await resp.json();
        const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (reply) {
          await sendInteractiveButtons(
            conv.phone,
            reply,
            [
              { id: 'MENU_1', title: tr(lang, 'Browse Products', 'பொருட்கள் பார்க்க') },
              { id: 'HUMAN_AGENT', title: tr(lang, 'Human Support', 'மனித உதவி') },
              { id: 'MENU_0', title: tr(lang, 'Main Menu', 'முதன்மை மெனு') },
            ],
            { preferredChannel: channel, shopId: conv.selectedShopId }
          );
          return;
        }
      }
    } catch (err) {
      console.error('[WhatsAppAI] Gemini error, falling back to DB reply:', err);
    }
  }

  // Deterministic DB-grounded fallback if GEMINI_API_KEY is missing or unavailable
  const fallbackLines: string[] = [];
  if (context.matchingInStockProducts.length > 0) {
    fallbackLines.push(
      tr(lang, 'Here are matching in-stock items from Rappani Store:', 'கையிருப்பில் உள்ள பொருட்கள்:')
    );
    for (const p of context.matchingInStockProducts.slice(0, 5)) {
      fallbackLines.push(`• *${p.name}* (${p.category}) — ₹${p.priceINR}`);
    }
  } else {
    fallbackLines.push(
      tr(
        lang,
        `Rappani Store serves Tirunelveli District (627xxx) with a delivery fee of ₹${context.deliveryChargeOncePerOrderINR} per order${context.freeDeliveryAboveINR > 0 ? ` (FREE delivery on orders ₹${context.freeDeliveryAboveINR} and above)` : ''}.`,
        `ரப்பானி ஸ்டோர் திருநெல்வேலி மாவட்டத்திற்கு (₹${context.deliveryChargeOncePerOrderINR} டெலிவரி கட்டணம்${context.freeDeliveryAboveINR > 0 ? `, ₹${context.freeDeliveryAboveINR}+ ஆர்டர்களுக்கு இலவச டெலிவரி` : ''}) சேவை வழங்குகிறது.`
      )
    );
  }
  fallbackLines.push(
    tr(lang, '\nTap *Human Support* to chat with staff or *Main Menu* to shop.', '\nமனித உதவி அல்லது முதன்மை மெனுவை தேர்ந்தெடுக்கவும்.')
  );

  await sendInteractiveButtons(
    conv.phone,
    fallbackLines.join('\n'),
    [
      { id: 'HUMAN_AGENT', title: tr(lang, 'Human Support', 'மனித உதவி') },
      { id: 'MENU_1', title: tr(lang, 'Browse Products', 'பொருட்கள் பார்க்க') },
      { id: 'MENU_0', title: tr(lang, 'Main Menu', 'முதன்மை மெனு') },
    ],
    { preferredChannel: channel, shopId: conv.selectedShopId }
  );
}

// ---------- UNIFIED INBOUND MESSAGE ROUTER ----------

export interface InboundWhatsAppPayload {
  wamid?: string;
  rawPhone: string;
  customerName?: string;
  text?: string;
  interactiveId?: string;
  interactiveTitle?: string;
  channel: 'cloud' | 'baileys';
}

export async function processInboundWhatsAppMessage(payload: InboundWhatsAppPayload): Promise<void> {
  const formattedPhone = formatWhatsAppPhone(payload.rawPhone);
  if (!formattedPhone) return;

  // 1. Deduplicate by Cloud API wamid
  if (payload.wamid) {
    const claimed = await claimEventId(`msg:${payload.wamid}`, 'wamid', {
      phone: formattedPhone,
    });
    if (!claimed) return;
  }

  // 2. Rate limiting guard
  if (!checkInboundRateLimit(formattedPhone)) {
    console.warn(`[WhatsAppEngine] Rate limit hit for ${formattedPhone}`);
    return;
  }

  const rawInput = (payload.interactiveTitle || payload.text || '').trim();
  const actionId = (payload.interactiveId || '').trim();
  const lowerText = (payload.text || '').trim().toLowerCase();

  // Log every inbound message for Admin Conversation Viewer
  await WhatsAppMessageLog.create({
    wamid: payload.wamid || undefined,
    direction: 'in',
    phone: formattedPhone,
    channel: payload.channel,
    messageType: actionId ? 'interactive' : 'text',
    body: rawInput || actionId,
    status: 'received',
  }).catch(() => null);

  let conv: any = await WhatsAppConversation.findOne({ phone: formattedPhone });
  if (!conv) {
    const cfg = await getGlobalBotConfig();
    conv = await WhatsAppConversation.create({
      phone: formattedPhone,
      rawPhone: payload.rawPhone,
      customerName: payload.customerName || '',
      language: cfg.defaultLanguage || 'en',
      state: 'MAIN_MENU',
      channel: payload.channel,
      consentOptIn: true,
    });
  } else {
    conv.rawPhone = payload.rawPhone;
    if (payload.customerName && !conv.customerName) conv.customerName = payload.customerName;
    conv.channel = payload.channel;
  }

  conv.lastMessageText = rawInput || actionId;
  conv.lastMessageAt = new Date();
  conv.unreadCount = (conv.unreadCount || 0) + 1;

  // Consent opt-out / opt-in commands
  if (lowerText === 'stop' || lowerText === 'unsubscribe') {
    conv.consentOptIn = false;
    await conv.save();
    await sendCloudText(
      formattedPhone,
      'You have been opted out of promotional WhatsApp messages. Reply *START* anytime to re-enable.',
      { preferredChannel: payload.channel, bypassConsentCheck: true }
    );
    return;
  }
  if (lowerText === 'start' && conv.consentOptIn === false) {
    conv.consentOptIn = true;
    await conv.save();
  }

  const cfg = await getGlobalBotConfig();
  if (cfg.botEnabled === false) {
    await conv.save();
    return;
  }

  // Human takeover mode pauses bot auto-responses unless user explicitly asks to resume bot/menu
  if (conv.humanTakeover && !['menu', 'bot', '0', 'hi', 'hello'].includes(lowerText) && actionId !== 'MENU_0') {
    await conv.save();
    return;
  }
  if (conv.humanTakeover && (['menu', 'bot', '0'].includes(lowerText) || actionId === 'MENU_0')) {
    conv.humanTakeover = false;
    conv.humanTakeoverBy = '';
  }

  await conv.save();
  const lang = getLang(conv);

  // Global reset / greeting keywords
  if (
    ['hi', 'hello', 'hey', 'menu', 'start', '0', 'வணக்கம்', 'vanakkam'].includes(lowerText) ||
    actionId === 'MENU_0'
  ) {
    // Auto-detect Tamil if user greeted in Tamil
    if (lowerText === 'வணக்கம்' || lowerText === 'vanakkam') {
      conv.language = 'ta';
      await conv.save();
    }
    return sendMainMenu(conv, payload.channel);
  }

  // Coupon shortcut: "COUPON SAVE10"
  if (lowerText.startsWith('coupon ')) {
    const code = rawInput.slice(7).trim().toUpperCase();
    const coupon: any = await m('Coupon').findOne({ code, isActive: true }).lean();
    if (!coupon) {
      await sendCloudText(
        conv.phone,
        tr(lang, `Coupon *${code}* is invalid or expired.`, `*${code}* கூப்பன் செல்லுபடியாகாது.`),
        { preferredChannel: payload.channel }
      );
      return;
    }
    conv.couponCode = coupon.code;
    await conv.save();
    return sendCartSummary(
      conv,
      payload.channel,
      tr(lang, `Coupon *${coupon.code}* (${coupon.discountPercent}% OFF) applied!`, `*${coupon.code}* கூப்பன் பயன்படுத்தப்பட்டது!`)
    );
  }

  // Global interactive IDs & quick commands
  if (actionId === 'HUMAN_AGENT' || lowerText === 'support') {
    return handleAiOrSupport(conv, 'human agent', payload.channel);
  }
  if (actionId === 'ACTION_CART' || lowerText === 'cart') {
    return sendCartSummary(conv, payload.channel);
  }
  if (actionId === 'CART_CLEAR') {
    conv.cart = [];
    conv.couponCode = '';
    await conv.save();
    return sendCartSummary(conv, payload.channel, tr(lang, 'Cart cleared.', 'கூடை காலி செய்யப்பட்டது.'));
  }
  if (actionId === 'CHECKOUT_START' || lowerText === 'checkout') {
    return startCheckoutFlow(conv, payload.channel);
  }
  if (actionId === 'MENU_LANG' || lowerText === 'tamil' || lowerText === 'english') {
    conv.language = lowerText === 'tamil' ? 'ta' : lowerText === 'english' ? 'en' : lang === 'ta' ? 'en' : 'ta';
    await conv.save();
    return sendMainMenu(conv, payload.channel);
  }
  if (actionId.startsWith('ADDQTY_')) {
    const parts = actionId.split('_');
    const qty = Math.max(1, Number(parts[parts.length - 1]) || 1);
    const pid = parts.slice(1, -1).join('_');
    return addProductToCart(conv, pid, qty, payload.channel);
  }

  // Main Menu Option Dispatch
  const resolvedMenuChoice =
    actionId.startsWith('MENU_')
      ? actionId
      : conv.state === 'MAIN_MENU' && /^[1-9]$/.test(lowerText)
      ? `MENU_${lowerText === '9' ? 'LANG' : lowerText}`
      : '';

  if (resolvedMenuChoice === 'MENU_1') return sendShopsMenu(conv, payload.channel);
  if (resolvedMenuChoice === 'MENU_2') return startCheckoutFlow(conv, payload.channel);
  if (resolvedMenuChoice === 'MENU_3') {
    conv.state = 'TRACK_ORDER_ID';
    await conv.save();
    await sendCloudText(
      conv.phone,
      tr(lang, 'Please enter your *Order ID* (example: `RAP1025`):', 'உங்கள் *ஆர்டர் எண்ணை (Order ID)* அனுப்பவும்:'),
      { preferredChannel: payload.channel }
    );
    return;
  }
  if (resolvedMenuChoice === 'MENU_4') {
    conv.state = 'CANCEL_ORDER_ID';
    await conv.save();
    await sendCloudText(
      conv.phone,
      tr(lang, 'Enter the *Order ID* you want to cancel:', 'ரத்து செய்ய வேண்டிய *ஆர்டர் எண்ணை* அனுப்பவும்:'),
      { preferredChannel: payload.channel }
    );
    return;
  }
  if (resolvedMenuChoice === 'MENU_5') return handlePreviousOrders(conv, payload.channel);
  if (resolvedMenuChoice === 'MENU_6') return handleOffersAndCoupons(conv, payload.channel);
  if (resolvedMenuChoice === 'MENU_7') {
    conv.state = 'RETURN_ORDER_ID';
    await conv.save();
    await sendCloudText(
      conv.phone,
      tr(
        lang,
        'Enter the *Order ID* for your Return or Refund request:',
        'திரும்பப் பெறல் / பணம் திரும்பப் பெற வேண்டிய *ஆர்டர் எண்ணை* அனுப்பவும்:'
      ),
      { preferredChannel: payload.channel }
    );
    return;
  }
  if (resolvedMenuChoice === 'MENU_8') {
    conv.state = 'AI_SUPPORT';
    await conv.save();
    await sendInteractiveButtons(
      conv.phone,
      tr(
        lang,
        '💬 Ask any question about products, delivery (Tirunelveli only), timings, or your orders — or tap *Human Support* to talk to our team.',
        '💬 பொருட்கள், டெலிவரி அல்லது ஆர்டர்கள் பற்றி எந்த கேள்வியையும் கேளுங்கள் — அல்லது *மனித உதவி* அழுத்தவும்.'
      ),
      [
        { id: 'HUMAN_AGENT', title: tr(lang, 'Human Support', 'மனித உதவி') },
        { id: 'MENU_0', title: tr(lang, 'Main Menu', 'முதன்மை மெனு') },
      ],
      { preferredChannel: payload.channel }
    );
    return;
  }

  // State-Specific Input Handlers
  if (conv.state === 'BROWSE_SHOPS') {
    const shops: any[] = await m('Shop').find({ status: { $ne: 'inactive' } }).sort({ name: 1 }).lean();
    let chosenShop: any = null;
    if (actionId.startsWith('SHOP_')) {
      const sid = actionId.replace(/^SHOP_/, '');
      chosenShop = shops.find((s) => s.id === sid);
    } else if (/^\d+$/.test(lowerText)) {
      chosenShop = shops[Number(lowerText) - 1];
    } else {
      chosenShop = shops.find((s) => s.name.toLowerCase().includes(lowerText));
    }
    if (chosenShop) return sendCategoriesMenu(conv, chosenShop.id, payload.channel);
  }

  if (conv.state === 'BROWSE_CATEGORIES') {
    if (actionId === 'BACK_SHOPS') return sendShopsMenu(conv, payload.channel);
    const products: any[] = await m('Product')
      .find({
        shopId: conv.selectedShopId,
        isVisible: { $ne: false },
        $or: [{ stock: { $gt: 0 } }, { stock: { $exists: false } }],
      })
      .lean();
    const cats = [...new Set(products.map((p) => p.category).filter(Boolean))].sort();
    let chosenCat = '';
    if (actionId.startsWith('CAT_')) {
      const idx = Number(actionId.split('_')[1]);
      chosenCat = cats[idx] || '';
    } else if (/^\d+$/.test(lowerText)) {
      chosenCat = cats[Number(lowerText) - 1] || '';
    } else {
      chosenCat = cats.find((c) => c.toLowerCase().includes(lowerText)) || '';
    }
    if (chosenCat) return sendProductsMenu(conv, conv.selectedShopId, chosenCat, 0, payload.channel);
  }

  if (conv.state === 'BROWSE_PRODUCTS') {
    if (actionId === 'PROD_NEXT') {
      return sendProductsMenu(
        conv,
        conv.selectedShopId,
        conv.selectedCategory,
        (conv.pageOffset || 0) + 7,
        payload.channel
      );
    }
    if (actionId === 'BACK_CATS') {
      return sendCategoriesMenu(conv, conv.selectedShopId, payload.channel);
    }
    if (actionId.startsWith('PROD_')) {
      return sendProductDetail(conv, actionId.replace(/^PROD_/, ''), payload.channel);
    }
    if (/^\d+$/.test(lowerText)) {
      const products: any[] = await m('Product')
        .find({
          shopId: conv.selectedShopId,
          category: conv.selectedCategory,
          isVisible: { $ne: false },
          $or: [{ stock: { $gt: 0 } }, { stock: { $exists: false } }],
        })
        .sort({ isFeatured: -1, name: 1 })
        .skip(conv.pageOffset || 0)
        .limit(7)
        .lean();
      const picked = products[Number(lowerText) - 1];
      if (picked) return sendProductDetail(conv, picked.id, payload.channel);
    }
  }

  if (conv.state === 'PRODUCT_DETAIL' && /^\d+$/.test(lowerText) && conv.selectedProductId) {
    const qty = Math.min(20, Math.max(1, Number(lowerText)));
    return addProductToCart(conv, conv.selectedProductId, qty, payload.channel);
  }

  // Checkout Multi-Step State Machine
  if (conv.state === 'CHECKOUT_NAME') {
    const name = lowerText === 'same' && conv.customerName ? conv.customerName : rawInput;
    if (!name || name.length < 2) {
      await sendCloudText(conv.phone, tr(lang, 'Please enter a valid name:', 'சரியான பெயரை உள்ளிடவும்:'), {
        preferredChannel: payload.channel,
      });
      return;
    }
    conv.draftOrder.customerName = name;
    conv.state = 'CHECKOUT_DELIVERY_METHOD';
    await conv.save();
    await sendInteractiveButtons(
      conv.phone,
      tr(
        lang,
        'Step 2/5: Choose delivery method (Home Delivery is Tirunelveli District only):',
        'படி 2/5: டெலிவரி முறையை தேர்வு செய்யவும் (ஹோம் டெலிவரி திருநெல்வேலி மட்டும்):'
      ),
      [
        { id: 'DELIV_HOME', title: tr(lang, 'Home Delivery', 'ஹோம் டெலிவரி') },
        { id: 'DELIV_PICKUP', title: tr(lang, 'Store Pickup', 'நேரில் பெற') },
      ],
      { preferredChannel: payload.channel }
    );
    return;
  }

  if (conv.state === 'CHECKOUT_DELIVERY_METHOD') {
    const isPickup = actionId === 'DELIV_PICKUP' || lowerText.includes('pickup') || lowerText === '2';
    conv.draftOrder.deliveryMethod = isPickup ? 'Store Pickup' : 'Home Delivery';
    if (isPickup) {
      conv.draftOrder.address = 'Store Pickup — Tirunelveli';
      conv.draftOrder.pincode = '627001';
      conv.state = 'CHECKOUT_INSTRUCTIONS';
      await conv.save();
      await sendCloudText(
        conv.phone,
        tr(
          lang,
          'Step 4/5: Any pickup/delivery instructions? (Reply *NONE* to skip)',
          'படி 4/5: ஏதேனும் குறிப்புகள் உள்ளதா? (தவிர்க்க *NONE* என அனுப்பவும்)'
        ),
        { preferredChannel: payload.channel }
      );
      return;
    }
    conv.state = 'CHECKOUT_ADDRESS';
    await conv.save();
    await sendCloudText(
      conv.phone,
      tr(
        lang,
        'Step 3/5: Enter your *Tirunelveli Delivery Address* (Door No, Street, Area):',
        'படி 3/5: உங்கள் *திருநெல்வேலி முகவரியை* (கதவு எண், தெரு, பகுதி) அனுப்பவும்:'
      ),
      { preferredChannel: payload.channel }
    );
    return;
  }

  if (conv.state === 'CHECKOUT_ADDRESS') {
    if (!rawInput || rawInput.length < 5) {
      await sendCloudText(conv.phone, tr(lang, 'Please enter your full street address:', 'முழு முகவரியை அனுப்பவும்:'), {
        preferredChannel: payload.channel,
      });
      return;
    }
    conv.draftOrder.address = rawInput;
    conv.state = 'CHECKOUT_PINCODE';
    await conv.save();
    await sendCloudText(
      conv.phone,
      tr(
        lang,
        'Enter your 6-digit *Tirunelveli Pincode* (starts with 627, e.g., 627001):',
        'உங்கள் 6-இலக்க *திருநெல்வேலி அஞ்சல் குறியீட்டை* (627xxx) அனுப்பவும்:'
      ),
      { preferredChannel: payload.channel }
    );
    return;
  }

  if (conv.state === 'CHECKOUT_PINCODE') {
    const pin = rawInput.replace(/\D/g, '').slice(0, 6);
    const check = validateTirunelveliShippingAddress(
      {
        houseNo: conv.draftOrder.address,
        street: conv.draftOrder.address,
        city: 'Tirunelveli',
        district: 'Tirunelveli',
        state: 'Tamil Nadu',
        country: 'India',
        pincode: pin,
      },
      'home'
    );
    if (!check.valid) {
      await sendInteractiveButtons(
        conv.phone,
        check.reason || 'Sorry, Home Delivery is strictly available only inside Tirunelveli District (627xxx).',
        [
          { id: 'DELIV_PICKUP', title: tr(lang, 'Switch Store Pickup', 'நேரில் பெற') },
          { id: 'CANCEL_CHECKOUT', title: tr(lang, 'Cancel Order', 'ரத்து செய்') },
        ],
        { preferredChannel: payload.channel }
      );
      return;
    }
    conv.draftOrder.pincode = pin;
    conv.state = 'CHECKOUT_INSTRUCTIONS';
    await conv.save();
    await sendCloudText(
      conv.phone,
      tr(
        lang,
        'Step 4/5: Any *delivery instructions* or landmark? (Reply *NONE* to skip)',
        'படி 4/5: ஏதேனும் *டெலிவரி குறிப்பு* உள்ளதா? (தவிர்க்க *NONE*)'
      ),
      { preferredChannel: payload.channel }
    );
    return;
  }

  if (conv.state === 'CHECKOUT_INSTRUCTIONS') {
    conv.draftOrder.instructions = lowerText === 'none' || lowerText === 'skip' ? '' : rawInput;
    conv.state = 'CHECKOUT_PAYMENT';
    await conv.save();
    await sendInteractiveButtons(
      conv.phone,
      tr(lang, 'Step 5/5: Choose your *Payment Method*:', 'படி 5/5: *பணம் செலுத்தும் முறையை* தேர்வு செய்யவும்:'),
      [
        { id: 'PAY_COD', title: tr(lang, 'Cash on Delivery', 'பணம் டெலிவரியில்') },
        { id: 'PAY_ONLINE', title: tr(lang, 'Online (Razorpay)', 'ஆன்லைன் (Razorpay)') },
      ],
      { preferredChannel: payload.channel }
    );
    return;
  }

  if (conv.state === 'CHECKOUT_PAYMENT') {
    const isOnline = actionId === 'PAY_ONLINE' || lowerText.includes('online') || lowerText.includes('razorpay') || lowerText === '2';
    conv.draftOrder.paymentMethod = isOnline ? 'Online Payment' : 'Cash on Delivery';
    await conv.save();
    return showCheckoutOrderSummary(conv, payload.channel);
  }

  if (conv.state === 'CHECKOUT_CONFIRM') {
    if (actionId === 'CONFIRM_ORDER' || ['confirm', 'yes', 'ok', '1'].includes(lowerText)) {
      return finalizeWhatsAppOrder(conv, payload.channel);
    }
    if (actionId === 'CANCEL_CHECKOUT' || ['cancel', 'no', '2'].includes(lowerText)) {
      conv.state = 'MAIN_MENU';
      await conv.save();
      await sendCloudText(
        conv.phone,
        tr(lang, 'Checkout cancelled. Your items remain in your cart.', 'ஆர்டர் ரத்து செய்யப்பட்டது.'),
        { preferredChannel: payload.channel }
      );
      return sendMainMenu(conv, payload.channel);
    }
  }

  // Tracking, Cancellation, Return/Refund State Handlers
  if (conv.state === 'TRACK_ORDER_ID') {
    return handleTrackOrderLookup(conv, rawInput, payload.channel);
  }

  if (conv.state === 'CANCEL_ORDER_ID') {
    const { found, authorized, order } = await findVerifiedCustomerOrder(conv, rawInput);
    if (!found || !authorized) {
      await sendCloudText(
        conv.phone,
        !found
          ? tr(lang, `Order *${rawInput}* not found.`, `ஆர்டர் *${rawInput}* கிடைக்கவில்லை.`)
          : tr(lang, '🔒 Verification failed: you can only cancel orders placed from your phone number.', '🔒 உங்கள் எண்ணில் உள்ள ஆர்டர்களை மட்டுமே ரத்து செய்ய முடியும்.'),
        { preferredChannel: payload.channel }
      );
      return sendMainMenu(conv, payload.channel);
    }
    if (['Delivered', 'Cancelled', 'Returned', 'Refunded'].includes(order.status)) {
      await sendCloudText(
        conv.phone,
        tr(lang, `Order *${order.id}* is already *${order.status}* and cannot be cancelled.`, `ஆர்டர் *${order.id}* ஏற்கனவே *${order.status}* நிலையில் உள்ளது.`),
        { preferredChannel: payload.channel }
      );
      return sendMainMenu(conv, payload.channel);
    }
    conv.state = 'CANCEL_REASON';
    conv.pendingRequest = { orderId: order.id, type: 'cancel', reason: '' };
    await conv.save();
    await sendInteractiveList(
      conv.phone,
      tr(lang, `Select a reason for cancelling Order *${order.id}*:`, `ஆர்டர் *${order.id}* ரத்து செய்வதற்கான காரணம்:`),
      tr(lang, 'Select Reason', 'காரணம் தேர்வு'),
      [
        {
          title: 'Cancellation Reasons',
          rows: [
            { id: 'CR_1', title: 'Ordered by mistake' },
            { id: 'CR_2', title: 'Changed my mind' },
            { id: 'CR_3', title: 'Need faster delivery' },
            { id: 'CR_4', title: 'Want to modify items' },
          ],
        },
      ],
      { preferredChannel: payload.channel }
    );
    return;
  }

  if (conv.state === 'CANCEL_REASON' && conv.pendingRequest?.orderId) {
    const reasonMap: Record<string, string> = {
      CR_1: 'Ordered by mistake',
      CR_2: 'Changed my mind',
      CR_3: 'Need faster delivery',
      CR_4: 'Want to modify items',
      '1': 'Ordered by mistake',
      '2': 'Changed my mind',
      '3': 'Need faster delivery',
      '4': 'Want to modify items',
    };
    const reason = reasonMap[actionId] || reasonMap[lowerText] || rawInput || 'Customer requested cancellation';
    const order: any = await m('Order').findOne({ id: conv.pendingRequest.orderId }).lean();
    if (!order) return sendMainMenu(conv, payload.channel);
    await createOrderRequestRecord(conv, order, 'cancel', reason, payload.channel);
    return;
  }

  if (conv.state === 'RETURN_ORDER_ID') {
    const { found, authorized, order } = await findVerifiedCustomerOrder(conv, rawInput);
    if (!found || !authorized) {
      await sendCloudText(
        conv.phone,
        !found
          ? tr(lang, `Order *${rawInput}* not found.`, `ஆர்டர் *${rawInput}* கிடைக்கவில்லை.`)
          : tr(lang, '🔒 Verification failed: order belongs to another phone number.', '🔒 உங்கள் எண்ணில் உள்ள ஆர்டர்களை மட்டுமே கோர முடியும்.'),
        { preferredChannel: payload.channel }
      );
      return sendMainMenu(conv, payload.channel);
    }
    conv.state = 'RETURN_TYPE';
    conv.pendingRequest = { orderId: order.id, type: 'return', reason: '' };
    await conv.save();
    await sendInteractiveButtons(
      conv.phone,
      tr(lang, `Order *${order.id}* verified. Choose request type:`, `ஆர்டர் *${order.id}* சரிபார்க்கப்பட்டது. வகையை தேர்வு செய்யவும்:`),
      [
        { id: 'REQTYPE_RETURN', title: tr(lang, 'Return Product', 'பொருள் திரும்ப') },
        { id: 'REQTYPE_REFUND', title: tr(lang, 'Refund Request', 'பணம் திரும்ப') },
      ],
      { preferredChannel: payload.channel }
    );
    return;
  }

  if (conv.state === 'RETURN_TYPE') {
    const type = actionId === 'REQTYPE_REFUND' || lowerText.includes('refund') || lowerText === '2' ? 'refund' : 'return';
    conv.pendingRequest.type = type;
    conv.state = 'RETURN_REASON';
    await conv.save();
    await sendCloudText(
      conv.phone,
      tr(
        lang,
        `Please describe the reason for your *${type}* request (e.g., Damaged item, Wrong item, Quality issue):`,
        `*${type}* கோரிக்கைக்கான காரணத்தை அனுப்பவும்:`
      ),
      { preferredChannel: payload.channel }
    );
    return;
  }

  if (conv.state === 'RETURN_REASON' && conv.pendingRequest?.orderId) {
    const order: any = await m('Order').findOne({ id: conv.pendingRequest.orderId }).lean();
    if (!order) return sendMainMenu(conv, payload.channel);
    const reqType = conv.pendingRequest.type === 'refund' ? 'refund' : 'return';
    await createOrderRequestRecord(conv, order, reqType, rawInput || 'Customer return/refund request', payload.channel);
    return;
  }

  // Fallback for free-text customer queries: DB-grounded Gemini AI Support!
  return handleAiOrSupport(conv, rawInput, payload.channel);
}
