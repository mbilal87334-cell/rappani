import express from 'express';
import mongoose from 'mongoose';
import {
  formatWhatsAppPhone,
  getCloudApiPublicStatus,
  handleCloudStatusUpdate,
  retryMessageLogById,
  sendCloudText,
  verifyCloudConnection,
  verifyMetaWebhookSignature,
} from './whatsappCloud';
import {
  broadcastCouponOffer,
  notifyOrderRequestUpdate,
  notifyOrderStatusChanged,
  processInboundWhatsAppMessage,
} from './whatsappEngine';
import {
  ensureWhatsAppDefaults,
  getGlobalBotConfig,
  WhatsAppBotConfig,
  WhatsAppConversation,
  WhatsAppMessageLog,
  WhatsAppOrderRequest,
  WhatsAppTemplate,
} from './whatsappModels';

export function registerWhatsAppRoutes(
  app: express.Application,
  deps: {
    authenticateToken: any;
    verifyShopAdmin: any;
    verifySuperAdmin: any;
    baileysState: () => {
      connected: boolean;
      qr: string | null;
      status: string;
      error: string | null;
      phone: string | null;
      name: string | null;
    };
  }
) {
  const { authenticateToken, verifyShopAdmin, verifySuperAdmin, baileysState } = deps;

  // --- 1. OFFICIAL META WHATSAPP CLOUD API WEBHOOKS ---

  app.get('/api/whatsapp-webhook', (req, res) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];
    const expectedToken = (process.env.WHATSAPP_VERIFY_TOKEN || '').trim();

    if (mode === 'subscribe' && expectedToken && token === expectedToken) {
      return res.status(200).send(challenge);
    }
    return res.sendStatus(403);
  });

  app.post('/api/whatsapp-webhook', async (req: any, res) => {
    const sigHeader = req.headers['x-hub-signature-256'] as string | undefined;
    const sigCheck = verifyMetaWebhookSignature(req.rawBody, sigHeader);
    if (!sigCheck.valid) {
      console.warn('[WhatsAppWebhook] Rejected invalid Meta signature:', sigCheck.reason);
      return res.status(401).json({ error: sigCheck.reason || 'Invalid webhook signature' });
    }

    // Acknowledge Meta promptly; process entries cleanly
    res.sendStatus(200);

    try {
      await ensureWhatsAppDefaults();
      const body = req.body;
      if (!body || body.object !== 'whatsapp_business_account') return;

      const expectedPhoneId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();

      for (const entry of body.entry || []) {
        for (const change of entry.changes || []) {
          const value = change?.value;
          if (!value) continue;

          const phoneNumberId = value?.metadata?.phone_number_id;
          if (expectedPhoneId && phoneNumberId && phoneNumberId !== expectedPhoneId) {
            continue;
          }

          // Delivery / Read / Failed Status Webhooks
          if (Array.isArray(value.statuses)) {
            for (const st of value.statuses) {
              await handleCloudStatusUpdate(st);
            }
          }

          // Inbound Customer Messages
          if (Array.isArray(value.messages)) {
            const contactsMap = new Map<string, string>();
            for (const c of value.contacts || []) {
              if (c.wa_id && c.profile?.name) {
                contactsMap.set(String(c.wa_id), String(c.profile.name));
              }
            }

            for (const msg of value.messages) {
              const from = String(msg.from || '');
              const customerName = contactsMap.get(from) || '';
              let text = '';
              let interactiveId = '';
              let interactiveTitle = '';

              if (msg.type === 'text') {
                text = msg.text?.body || '';
              } else if (msg.type === 'interactive') {
                if (msg.interactive?.type === 'button_reply') {
                  interactiveId = msg.interactive.button_reply?.id || '';
                  interactiveTitle = msg.interactive.button_reply?.title || '';
                } else if (msg.interactive?.type === 'list_reply') {
                  interactiveId = msg.interactive.list_reply?.id || '';
                  interactiveTitle = msg.interactive.list_reply?.title || '';
                }
              } else if (msg.type === 'button') {
                interactiveId = msg.button?.payload || '';
                interactiveTitle = msg.button?.text || '';
              } else if (msg.type === 'image' || msg.type === 'document') {
                text = msg[msg.type]?.caption || '';
              }

              await processInboundWhatsAppMessage({
                wamid: msg.id,
                rawPhone: from,
                customerName,
                text,
                interactiveId,
                interactiveTitle,
                channel: 'cloud',
              });
            }
          }
        }
      }
    } catch (err) {
      console.error('[WhatsAppWebhook] Processing error:', err);
    }
  });

  // --- 2. ADMIN DASHBOARD & ANALYTICS (MULTI-SHOP RBAC) ---

  app.get('/api/admin/whatsapp/dashboard', authenticateToken, verifyShopAdmin, async (req: any, res) => {
    try {
      await ensureWhatsAppDefaults();
      const isShopAdmin = req.user.role === 'shopadmin';
      const shopId = req.user.shopId || '';

      const logFilter: any = isShopAdmin ? { shopId } : {};
      const convFilter: any = isShopAdmin
        ? { $or: [{ assignedShopId: shopId }, { selectedShopId: shopId }] }
        : {};
      const reqFilter: any = isShopAdmin ? { shopIds: shopId } : {};
      const orderFilter: any = {
        ...(isShopAdmin ? { shopIds: shopId } : {}),
        $or: [{ id: /^RAP/ }, { 'timeline.status': /WhatsApp/i }],
      };

      const Order = mongoose.model('Order');
      const [
        totalMessages,
        inboundMessages,
        outboundMessages,
        failedMessages,
        totalConversations,
        activeHandoffs,
        pendingRequests,
        waOrders,
        config,
        shopConfig,
      ] = await Promise.all([
        WhatsAppMessageLog.countDocuments(logFilter),
        WhatsAppMessageLog.countDocuments({ ...logFilter, direction: 'in' }),
        WhatsAppMessageLog.countDocuments({ ...logFilter, direction: 'out' }),
        WhatsAppMessageLog.countDocuments({ ...logFilter, status: 'failed' }),
        WhatsAppConversation.countDocuments(convFilter),
        WhatsAppConversation.countDocuments({ ...convFilter, humanTakeover: true }),
        WhatsAppOrderRequest.countDocuments({ ...reqFilter, status: 'Pending' }),
        Order.find(orderFilter).select('totalAmount status createdAt').lean(),
        getGlobalBotConfig(),
        isShopAdmin && shopId
          ? WhatsAppBotConfig.findOne({ key: `shop:${shopId}` }).lean()
          : Promise.resolve(null),
      ]);

      const whatsappOrdersRevenue = waOrders
        .filter((o: any) => o.status !== 'Cancelled')
        .reduce((acc: number, o: any) => acc + Number(o.totalAmount || 0), 0);

      // 7-day analytics series from real DB logs & orders
      const days: Array<{ date: string; messages: number; orders: number }> = [];
      for (let i = 6; i >= 0; i--) {
        const start = new Date();
        start.setHours(0, 0, 0, 0);
        start.setDate(start.getDate() - i);
        const end = new Date(start);
        end.setDate(end.getDate() + 1);

        const dayLabel = start.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' });
        const msgCount = await WhatsAppMessageLog.countDocuments({
          ...logFilter,
          createdAt: { $gte: start, $lt: end },
        });
        const ordCount = waOrders.filter((o: any) => {
          const d = new Date(o.createdAt);
          return d >= start && d < end;
        }).length;
        days.push({ date: dayLabel, messages: msgCount, orders: ordCount });
      }

      res.json({
        success: true,
        role: req.user.role,
        shopId: isShopAdmin ? shopId : null,
        cloudApi: getCloudApiPublicStatus(),
        baileys: baileysState(),
        metrics: {
          totalMessages,
          inboundMessages,
          outboundMessages,
          failedMessages,
          totalConversations,
          activeHandoffs,
          pendingRequests,
          whatsappOrdersCount: waOrders.length,
          whatsappOrdersRevenue,
        },
        analyticsSeries: days,
        config: isShopAdmin ? shopConfig || { key: `shop:${shopId}`, shopId } : config,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to load dashboard' });
    }
  });

  // Live Meta Graph API connection test (Super Admin)
  app.post('/api/admin/whatsapp/cloud/verify', authenticateToken, verifySuperAdmin, async (_req, res) => {
    const result = await verifyCloudConnection();
    res.json({
      success: result.connected,
      ...result,
      publicStatus: getCloudApiPublicStatus(),
    });
  });

  // Send manual test WhatsApp message
  app.post('/api/admin/whatsapp/cloud/test-message', authenticateToken, verifyShopAdmin, async (req: any, res) => {
    try {
      const { phone, message } = req.body;
      if (!phone || !message) {
        return res.status(400).json({ success: false, error: 'Phone and message are required' });
      }
      const shopId = req.user.role === 'shopadmin' ? req.user.shopId : req.body.shopId || '';
      const result = await sendCloudText(String(phone), String(message), {
        shopId,
        bypassConsentCheck: true,
      });
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to send test message' });
    }
  });

  // --- 3. CONVERSATIONS & HUMAN AGENT HANDOFF ---

  app.get('/api/admin/whatsapp/conversations', authenticateToken, verifyShopAdmin, async (req: any, res) => {
    try {
      const isShopAdmin = req.user.role === 'shopadmin';
      const filter: any = isShopAdmin
        ? { $or: [{ assignedShopId: req.user.shopId }, { selectedShopId: req.user.shopId }] }
        : {};
      if (req.query.handoff === 'true') filter.humanTakeover = true;

      const conversations = await WhatsAppConversation.find(filter)
        .sort({ humanTakeover: -1, lastMessageAt: -1 })
        .limit(100)
        .lean();
      res.json({ success: true, conversations });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Server error' });
    }
  });

  app.get('/api/admin/whatsapp/conversations/:phone/messages', authenticateToken, verifyShopAdmin, async (req: any, res) => {
    try {
      const phone = formatWhatsAppPhone(req.params.phone);
      const conv: any = await WhatsAppConversation.findOne({ phone });
      if (!conv) return res.status(404).json({ success: false, error: 'Conversation not found' });

      if (
        req.user.role === 'shopadmin' &&
        conv.assignedShopId !== req.user.shopId &&
        conv.selectedShopId !== req.user.shopId
      ) {
        return res.status(403).json({ success: false, error: 'Access denied to another shop conversation' });
      }

      conv.unreadCount = 0;
      await conv.save();

      const messages = await WhatsAppMessageLog.find({ phone })
        .sort({ createdAt: 1 })
        .limit(150)
        .lean();
      res.json({ success: true, conversation: conv, messages });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Server error' });
    }
  });

  app.post('/api/admin/whatsapp/conversations/:phone/reply', authenticateToken, verifyShopAdmin, async (req: any, res) => {
    try {
      const phone = formatWhatsAppPhone(req.params.phone);
      const { message } = req.body;
      if (!message || !String(message).trim()) {
        return res.status(400).json({ success: false, error: 'Message text is required' });
      }
      const conv: any = await WhatsAppConversation.findOne({ phone });
      if (
        conv &&
        req.user.role === 'shopadmin' &&
        conv.assignedShopId &&
        conv.assignedShopId !== req.user.shopId &&
        conv.selectedShopId !== req.user.shopId
      ) {
        return res.status(403).json({ success: false, error: 'Access denied' });
      }

      const shopId = req.user.role === 'shopadmin' ? req.user.shopId : conv?.selectedShopId || '';
      const result = await sendCloudText(phone, String(message).trim(), {
        shopId,
        bypassConsentCheck: true,
      });

      if (conv) {
        conv.humanTakeover = true;
        conv.humanTakeoverBy = req.user.username || req.user.role;
        conv.unreadCount = 0;
        conv.lastMessageText = String(message).trim();
        conv.lastMessageAt = new Date();
        await conv.save();
      }

      res.json({ ...result, humanTakeover: true });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Reply failed' });
    }
  });

  app.post('/api/admin/whatsapp/conversations/:phone/release', authenticateToken, verifyShopAdmin, async (req: any, res) => {
    try {
      const phone = formatWhatsAppPhone(req.params.phone);
      const conv: any = await WhatsAppConversation.findOne({ phone });
      if (!conv) return res.status(404).json({ success: false, error: 'Conversation not found' });
      if (
        req.user.role === 'shopadmin' &&
        conv.assignedShopId !== req.user.shopId &&
        conv.selectedShopId !== req.user.shopId
      ) {
        return res.status(403).json({ success: false, error: 'Access denied' });
      }
      conv.humanTakeover = false;
      conv.humanTakeoverBy = '';
      conv.state = 'MAIN_MENU';
      await conv.save();
      await sendCloudText(
        phone,
        '🤖 Our automated Rappani Store Assistant is back online. Reply *MENU* anytime!',
        { shopId: conv.selectedShopId || '', bypassConsentCheck: true }
      );
      res.json({ success: true, humanTakeover: false });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Server error' });
    }
  });

  // --- 4. CANCELLATION, RETURN & REFUND WORKFLOW ---

  app.get('/api/admin/whatsapp/requests', authenticateToken, verifyShopAdmin, async (req: any, res) => {
    try {
      const filter: any = req.user.role === 'shopadmin' ? { shopIds: req.user.shopId } : {};
      if (req.query.status && req.query.status !== 'All') filter.status = req.query.status;
      const requests = await WhatsAppOrderRequest.find(filter).sort({ createdAt: -1 }).limit(100).lean();
      res.json({ success: true, requests });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Server error' });
    }
  });

  app.post('/api/admin/whatsapp/requests/:id/decision', authenticateToken, verifyShopAdmin, async (req: any, res) => {
    try {
      const { id } = req.params;
      const { action, adminNotes } = req.body; // action: 'approve' | 'reject' | 'refund'
      const reqDoc: any = await WhatsAppOrderRequest.findOne({ id });
      if (!reqDoc) return res.status(404).json({ success: false, error: 'Request not found' });

      if (req.user.role === 'shopadmin' && !reqDoc.shopIds.includes(req.user.shopId)) {
        return res.status(403).json({ success: false, error: 'Access denied to another shop request' });
      }

      const Order = mongoose.model('Order');
      const Product = mongoose.model('Product');
      const order: any = await Order.findOne({ id: reqDoc.orderId });

      if (action === 'refund') {
        const verifiedPaid =
          order &&
          order.paymentStatus === 'Paid' &&
          (Boolean(order.razorpayPaymentId) || order.paymentMethod !== 'Cash on Delivery');
        if (!verifiedPaid || !reqDoc.paymentVerified) {
          return res.status(400).json({
            success: false,
            error:
              'Refund blocked: online payment has not been verified as Paid for this order.',
          });
        }
        reqDoc.status = 'Refunded';
        if (order) {
          const prev = order.status;
          order.status = 'Refunded';
          order.paymentStatus = 'Refunded';
          order.timeline.push({ status: 'Refunded', date: new Date() });
          await order.save();
          await notifyOrderStatusChanged(order, prev, 'Refunded');
        }
      } else if (action === 'approve') {
        reqDoc.status = 'Approved';
        if (order && reqDoc.type === 'cancel' && order.status !== 'Cancelled') {
          const prev = order.status;
          order.status = 'Cancelled';
          order.timeline.push({ status: 'Cancelled', date: new Date() });
          await order.save();
          // Restore product stock cleanly on approved cancellation
          for (const item of order.items || []) {
            if (item?.product?.id) {
              await Product.updateOne(
                { id: item.product.id, stock: { $exists: true } },
                { $inc: { stock: Number(item.quantity || 1) } }
              );
            }
          }
          await notifyOrderStatusChanged(order, prev, 'Cancelled');
        } else if (order && reqDoc.type === 'return') {
          const prev = order.status;
          order.status = 'Returned';
          order.timeline.push({ status: 'Returned', date: new Date() });
          await order.save();
          await notifyOrderStatusChanged(order, prev, 'Returned');
        }
      } else if (action === 'reject') {
        reqDoc.status = 'Rejected';
      } else {
        return res.status(400).json({ success: false, error: 'Invalid decision action' });
      }

      reqDoc.adminNotes = adminNotes || '';
      reqDoc.processedBy = req.user.username || req.user.role;
      reqDoc.processedAt = new Date();
      await reqDoc.save();

      await notifyOrderRequestUpdate(reqDoc);

      res.json({ success: true, request: reqDoc });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to process decision' });
    }
  });

  // --- 5. MESSAGE TEMPLATES CRUD ---

  app.get('/api/admin/whatsapp/templates', authenticateToken, verifyShopAdmin, async (_req, res) => {
    try {
      await ensureWhatsAppDefaults();
      const templates = await WhatsAppTemplate.find().sort({ category: 1, name: 1 }).lean();
      res.json({ success: true, templates });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Server error' });
    }
  });

  app.post('/api/admin/whatsapp/templates', authenticateToken, verifySuperAdmin, async (req, res) => {
    try {
      const { name, displayName, category, language, header, body, footer, buttons, metaStatus } = req.body;
      if (!name || !displayName || !body) {
        return res.status(400).json({ success: false, error: 'Name, displayName, and body are required' });
      }
      const cleanName = String(name).trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
      const tpl = await WhatsAppTemplate.create({
        name: cleanName,
        displayName,
        category: category || 'UTILITY',
        language: language || 'en',
        header: header || '',
        body,
        footer: footer || 'Rappani Store • Tirunelveli',
        buttons: Array.isArray(buttons) ? buttons : [],
        metaStatus: metaStatus || 'LOCAL_DRAFT',
      });
      res.json({ success: true, template: tpl });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to create template' });
    }
  });

  app.put('/api/admin/whatsapp/templates/:name', authenticateToken, verifySuperAdmin, async (req, res) => {
    try {
      const tpl = await WhatsAppTemplate.findOneAndUpdate(
        { name: req.params.name },
        { $set: req.body },
        { new: true }
      );
      if (!tpl) return res.status(404).json({ success: false, error: 'Template not found' });
      res.json({ success: true, template: tpl });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Server error' });
    }
  });

  app.delete('/api/admin/whatsapp/templates/:name', authenticateToken, verifySuperAdmin, async (req, res) => {
    try {
      await WhatsAppTemplate.deleteOne({ name: req.params.name });
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Server error' });
    }
  });

  // --- 6. BOT SETTINGS & SHOP-WISE WHATSAPP SETTINGS ---

  app.get('/api/admin/whatsapp/settings', authenticateToken, verifyShopAdmin, async (req: any, res) => {
    try {
      await ensureWhatsAppDefaults();
      const Shop = mongoose.model('Shop');
      if (req.user.role === 'shopadmin') {
        const shopId = req.user.shopId;
        const [shopCfg, shop] = await Promise.all([
          WhatsAppBotConfig.findOne({ key: `shop:${shopId}` }).lean(),
          Shop.findOne({ id: shopId }).select('id name whatsapp phone email').lean(),
        ]);
        return res.json({
          success: true,
          role: 'shopadmin',
          shopConfig: shopCfg || { key: `shop:${shopId}`, shopId, notifyPhone: (shop as any)?.whatsapp || '' },
          shop,
        });
      }

      const [globalConfig, shopConfigs, shops] = await Promise.all([
        getGlobalBotConfig(),
        WhatsAppBotConfig.find({ key: /^shop:/ }).lean(),
        Shop.find().select('id name whatsapp phone status isOpen').lean(),
      ]);
      res.json({
        success: true,
        role: 'superadmin',
        globalConfig,
        shopConfigs,
        shops,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Server error' });
    }
  });

  app.put('/api/admin/whatsapp/settings', authenticateToken, verifyShopAdmin, async (req: any, res) => {
    try {
      const Shop = mongoose.model('Shop');
      if (req.user.role === 'shopadmin') {
        const shopId = req.user.shopId;
        const { notifyPhone, autoNotifyOrderCreated, autoNotifyStatusChange, supportPhone } = req.body;
        const cfg = await WhatsAppBotConfig.findOneAndUpdate(
          { key: `shop:${shopId}` },
          {
            $set: {
              shopId,
              notifyPhone: notifyPhone || '',
              supportPhone: supportPhone || '',
              ...(autoNotifyOrderCreated !== undefined ? { autoNotifyOrderCreated } : {}),
              ...(autoNotifyStatusChange !== undefined ? { autoNotifyStatusChange } : {}),
            },
          },
          { upsert: true, new: true }
        );
        if (notifyPhone !== undefined) {
          await Shop.updateOne({ id: shopId }, { $set: { whatsapp: notifyPhone } });
        }
        return res.json({ success: true, shopConfig: cfg });
      }

      // Super Admin can update global settings or a specific shop config
      if (req.body.shopId) {
        const sId = String(req.body.shopId);
        const cfg = await WhatsAppBotConfig.findOneAndUpdate(
          { key: `shop:${sId}` },
          { $set: { ...req.body, key: `shop:${sId}`, shopId: sId } },
          { upsert: true, new: true }
        );
        if (req.body.notifyPhone !== undefined) {
          await Shop.updateOne({ id: sId }, { $set: { whatsapp: req.body.notifyPhone } });
        }
        return res.json({ success: true, shopConfig: cfg });
      }

      const allowed = { ...req.body };
      delete allowed.key;
      const updated = await WhatsAppBotConfig.findOneAndUpdate(
        { key: 'global' },
        { $set: allowed },
        { upsert: true, new: true }
      );
      res.json({ success: true, globalConfig: updated });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to update settings' });
    }
  });

  // --- 7. MESSAGE LOGS, FAILED RETRIES & PROMO BROADCAST ---

  app.get('/api/admin/whatsapp/logs', authenticateToken, verifyShopAdmin, async (req: any, res) => {
    try {
      const filter: any = req.user.role === 'shopadmin' ? { shopId: req.user.shopId } : {};
      if (req.query.status && req.query.status !== 'all') filter.status = req.query.status;
      if (req.query.direction && req.query.direction !== 'all') filter.direction = req.query.direction;
      if (req.query.phone) filter.phone = { $regex: String(req.query.phone).replace(/\D/g, '') };

      const logs = await WhatsAppMessageLog.find(filter)
        .sort({ createdAt: -1 })
        .limit(120)
        .lean();
      res.json({ success: true, logs });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Server error' });
    }
  });

  app.post('/api/admin/whatsapp/logs/:id/retry', authenticateToken, verifyShopAdmin, async (req: any, res) => {
    try {
      const log: any = await WhatsAppMessageLog.findById(req.params.id).lean();
      if (!log) return res.status(404).json({ success: false, error: 'Log not found' });
      if (req.user.role === 'shopadmin' && log.shopId !== req.user.shopId) {
        return res.status(403).json({ success: false, error: 'Access denied' });
      }
      const result = await retryMessageLogById(req.params.id);
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Retry failed' });
    }
  });

  app.post('/api/admin/whatsapp/offers/broadcast', authenticateToken, verifySuperAdmin, async (req, res) => {
    try {
      const { couponId } = req.body;
      const Coupon = mongoose.model('Coupon');
      const coupon: any = await Coupon.findById(couponId).lean();
      if (!coupon) return res.status(404).json({ success: false, error: 'Coupon not found' });
      const stats = await broadcastCouponOffer(coupon);
      res.json({ success: true, ...stats });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Broadcast failed' });
    }
  });
}
