import bcrypt from 'bcryptjs';
import express from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import {
  addAdminStreamSubscriber,
  addOrderStreamSubscriber,
  assignSpecificRiderAtomically,
  createOrSyncDeliveryTaskForOrder,
  dispatchDeliveryTask,
  removeAdminStreamSubscriber,
  removeOrderStreamSubscriber,
  riderRespondToTask,
  updateDeliveryTaskStatus,
  updateRiderGpsLocation,
} from './deliveryEngine';
import { evaluateDeliveryServiceability } from './deliveryDistance';
import {
  DeliveryApiLog,
  DeliveryPartner,
  DeliverySettings,
  DeliveryTask,
  ensureDeliveryDefaults,
  getEffectiveDeliverySettings,
} from './deliveryModels';
import {
  EXTERNAL_PROVIDER_REGISTRY,
  getProvidersPublicSummary,
} from './deliveryProviders';
import { normalizeMobile10 } from './whatsappCloud';

function getJwtSecret(): string {
  return process.env.JWT_SECRET || 'rappani_super_secret_jwt_key_2026';
}

export function verifyRiderToken(req: any, res: any, next: any) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ success: false, error: 'Rider authentication required' });

  jwt.verify(token, getJwtSecret(), (err: any, user: any) => {
    if (err || !user || user.role !== 'rider') {
      return res.status(403).json({ success: false, error: 'Valid delivery partner token required' });
    }
    req.rider = user;
    next();
  });
}

async function authorizeOrderTracker(req: any, order: any): Promise<boolean> {
  // Check Bearer token (admin or logged-in customer) OR matching verified phone query
  const authHeader = req.headers['authorization'];
  const token = (authHeader && authHeader.split(' ')[1]) || (req.query?.token as string) || '';
  if (token) {
    try {
      const decoded: any = jwt.verify(token, getJwtSecret());
      if (decoded.role === 'superadmin') return true;
      if (decoded.role === 'shopadmin' && order.shopIds?.includes(decoded.shopId)) return true;
      if (decoded.role === 'rider') {
        const task: any = await DeliveryTask.findOne({ orderId: order.id }).lean();
        if (task?.riderId === decoded.id) return true;
      }
      if (decoded.phone && normalizeMobile10(decoded.phone) === normalizeMobile10(order.customerPhone)) {
        return true;
      }
    } catch {
      // Fall through to phone verification check
    }
  }

  const queryPhone = normalizeMobile10(String(req.query?.phone || ''));
  if (queryPhone && queryPhone.length === 10 && queryPhone === normalizeMobile10(order.customerPhone)) {
    return true;
  }
  return false;
}

export function registerDeliveryRoutes(
  app: express.Application,
  deps: {
    authenticateToken: any;
    verifyShopAdmin: any;
    verifySuperAdmin: any;
  }
) {
  const { authenticateToken, verifyShopAdmin, verifySuperAdmin } = deps;

  // --- 1. PUBLIC SERVICEABILITY CHECK & CUSTOMER LIVE TRACKING ---

  app.post('/api/delivery/check-serviceability', async (req, res) => {
    try {
      const { shopId, shippingAddress, items, orderAmount } = req.body || {};
      const resolvedShopId =
        shopId || items?.[0]?.product?.shopId || items?.[0]?.product?.storeId || 'main-shop';
      const computedItemsAmount =
        orderAmount !== undefined
          ? Number(orderAmount)
          : Array.isArray(items) && items.length > 0
          ? items.reduce((sum: number, i: any) => {
              const p = Number(i?.product?.price ?? i?.effectivePrice ?? i?.price ?? 0);
              const q = Math.max(1, Number(i?.quantity || 1));
              return sum + p * q;
            }, 0)
          : undefined;
      const result = await evaluateDeliveryServiceability({
        shopId: resolvedShopId,
        shippingAddress,
        allowGeocode: true,
        orderAmount: computedItemsAmount,
      });
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Serviceability check failed' });
    }
  });

  app.get('/api/delivery/track/:orderId', async (req: any, res) => {
    try {
      const { orderId } = req.params;
      const Order = mongoose.models.Order;
      const order: any = Order ? await Order.findOne({ id: orderId }).lean() : null;
      if (!order) {
        return res.status(404).json({ success: false, error: 'Order not found' });
      }
      const allowed = await authorizeOrderTracker(req, order);
      if (!allowed) {
        return res.status(403).json({
          success: false,
          error: 'Unauthorized: verify your registered mobile number or sign in to track this order.',
        });
      }

      const task: any = await DeliveryTask.findOne({ orderId: order.id }).lean();
      if (!task) {
        return res.json({
          success: true,
          orderId: order.id,
          deliveryMethod: order.deliveryMethod || 'home',
          orderStatus: order.status,
          trackingStatus: order.trackingStatus,
          task: null,
        });
      }

      const isActiveTracking = !['Delivered', 'Cancelled', 'Delivery Failed'].includes(task.status);
      const showRiderContact = [
        'Rider Assigned',
        'Rider Accepted',
        'Preparing Order',
        'Ready for Pickup',
        'Picked Up',
        'Out for Delivery',
      ].includes(task.status);

      res.json({
        success: true,
        orderId: order.id,
        deliveryMethod: order.deliveryMethod || 'home',
        orderStatus: order.status,
        trackingStatus: order.trackingStatus,
        task: {
          id: task.id,
          status: task.status,
          provider: task.provider,
          isDemo: Boolean(task.isDemo),
          distanceKm: task.distanceKm,
          distanceMethod: task.distanceMethod,
          etaMinutes: task.etaMinutes,
          deliveryCharge: task.deliveryCharge,
          pickup: task.pickup
            ? {
                shopName: task.pickup.shopName,
                address: task.pickup.address,
                lat: task.pickup.lat,
                lng: task.pickup.lng,
              }
            : null,
          drop: task.drop
            ? {
                address: task.drop.address,
                lat: task.drop.lat,
                lng: task.drop.lng,
              }
            : null,
          rider: showRiderContact
            ? {
                name: task.riderName || task.externalBooking?.driverName || '',
                phone: task.riderPhone || task.externalBooking?.driverPhone || '',
                vehicle: task.riderVehicle || task.externalBooking?.vehicleNumber || '',
              }
            : null,
          externalTrackingUrl: task.externalBooking?.trackingUrl || '',
          liveLocation: isActiveTracking ? task.liveLocation : null,
          timeline: task.timeline || [],
        },
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to fetch tracking info' });
    }
  });

  app.get('/api/delivery/stream/:orderId', async (req: any, res) => {
    try {
      const { orderId } = req.params;
      const Order = mongoose.models.Order;
      const order: any = Order ? await Order.findOne({ id: orderId }).lean() : null;
      if (!order) return res.sendStatus(404);
      const allowed = await authorizeOrderTracker(req, order);
      if (!allowed) return res.sendStatus(403);

      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();
      res.write(`data: ${JSON.stringify({ type: 'connected', orderId })}\n\n`);

      addOrderStreamSubscriber(orderId, res);
      req.on('close', () => {
        removeOrderStreamSubscriber(orderId, res);
      });
    } catch {
      res.sendStatus(500);
    }
  });

  // --- 2. DELIVERY PARTNER ("RIDER") PORTAL ROUTES ---

  app.post('/api/delivery/rider/login', async (req, res) => {
    try {
      const { phone, password } = req.body || {};
      const phone10 = normalizeMobile10(String(phone || ''));
      if (!phone10 || phone10.length !== 10 || !password) {
        return res.status(400).json({ success: false, error: 'Valid 10-digit phone and password are required' });
      }
      const rider: any = await DeliveryPartner.findOne({ phone: phone10 });
      if (!rider) {
        return res.status(401).json({ success: false, error: 'Invalid credentials' });
      }
      if (!rider.isActive) {
        return res.status(403).json({ success: false, error: 'Your delivery partner account is deactivated. Contact Admin.' });
      }
      const validPass = bcrypt.compareSync(String(password), rider.passwordHash);
      if (!validPass) {
        return res.status(401).json({ success: false, error: 'Invalid credentials' });
      }

      const token = jwt.sign(
        { id: rider.id, role: 'rider', phone: rider.phone, name: rider.name, shopIds: rider.shopIds || [] },
        getJwtSecret(),
        { expiresIn: '7d' }
      );

      res.json({
        success: true,
        token,
        rider: {
          id: rider.id,
          name: rider.name,
          phone: rider.phone,
          vehicleType: rider.vehicleType,
          vehicleNumber: rider.vehicleNumber,
          shopIds: rider.shopIds || [],
          isAvailable: rider.isAvailable,
          isDemo: Boolean(rider.isDemo),
          activeOrderId: rider.activeOrderId,
          totalDeliveries: rider.totalDeliveries || 0,
        },
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Login failed' });
    }
  });

  app.get('/api/delivery/rider/me', verifyRiderToken, async (req: any, res) => {
    try {
      const rider: any = await DeliveryPartner.findOne({ id: req.rider.id }).select('-passwordHash').lean();
      if (!rider || !rider.isActive) {
        return res.status(403).json({ success: false, error: 'Rider account unavailable' });
      }
      const activeTask = rider.activeOrderId
        ? await DeliveryTask.findOne({ orderId: rider.activeOrderId }).lean()
        : await DeliveryTask.findOne({
            riderId: rider.id,
            status: { $nin: ['Delivered', 'Cancelled', 'Delivery Failed'] },
          }).lean();

      const history = await DeliveryTask.find({
        riderId: rider.id,
        status: { $in: ['Delivered', 'Cancelled', 'Delivery Failed'] },
      })
        .sort({ updatedAt: -1 })
        .limit(20)
        .lean();

      res.json({ success: true, rider, activeTask: activeTask || null, history });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to load profile' });
    }
  });

  app.post('/api/delivery/rider/availability', verifyRiderToken, async (req: any, res) => {
    try {
      const { isAvailable } = req.body || {};
      const rider: any = await DeliveryPartner.findOneAndUpdate(
        { id: req.rider.id, isActive: true },
        { $set: { isAvailable: Boolean(isAvailable) } },
        { new: true }
      )
        .select('-passwordHash')
        .lean();
      if (!rider) return res.status(404).json({ success: false, error: 'Rider not found' });
      res.json({ success: true, rider });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to update availability' });
    }
  });

  app.post('/api/delivery/rider/tasks/:id/respond', verifyRiderToken, async (req: any, res) => {
    try {
      const { decision, reason } = req.body || {};
      if (!['accept', 'reject'].includes(decision)) {
        return res.status(400).json({ success: false, error: 'Decision must be accept or reject' });
      }
      const result = await riderRespondToTask(req.params.id, req.rider.id, decision, reason);
      if (!result.success) return res.status(400).json(result);
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Response failed' });
    }
  });

  app.post('/api/delivery/rider/tasks/:id/status', verifyRiderToken, async (req: any, res) => {
    try {
      const { status, note } = req.body || {};
      const result = await updateDeliveryTaskStatus(req.params.id, status, {
        role: 'rider',
        id: req.rider.id,
        note,
      });
      if (!result.success) return res.status(400).json(result);
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Status update failed' });
    }
  });

  app.post('/api/delivery/rider/location', verifyRiderToken, async (req: any, res) => {
    try {
      const lat = Number(req.body?.lat);
      const lng = Number(req.body?.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
        return res.status(400).json({ success: false, error: 'Valid lat & lng required' });
      }
      const result = await updateRiderGpsLocation(
        req.rider.id,
        lat,
        lng,
        req.body?.heading,
        req.body?.speed
      );
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'GPS update failed' });
    }
  });

  // --- 3. ADMIN DELIVERY MANAGEMENT HUB ROUTES (MULTI-SHOP RBAC) ---

  app.get('/api/admin/delivery/stream', (req: any, res) => {
    const token = String(req.query?.token || '');
    if (!token) return res.sendStatus(401);
    jwt.verify(token, getJwtSecret(), (err: any, user: any) => {
      if (err || !user || !['superadmin', 'shopadmin'].includes(user.role)) {
        return res.sendStatus(403);
      }
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();
      res.write(`data: ${JSON.stringify({ type: 'connected', role: user.role })}\n\n`);
      const client = { res, role: user.role, shopId: user.shopId };
      addAdminStreamSubscriber(client);
      req.on('close', () => removeAdminStreamSubscriber(client));
    });
  });

  app.get('/api/admin/delivery/dashboard', authenticateToken, verifyShopAdmin, async (req: any, res) => {
    try {
      await ensureDeliveryDefaults();
      const isShopAdmin = req.user.role === 'shopadmin';
      const shopId = req.user.shopId;

      const taskFilter: any = isShopAdmin ? { shopId } : {};
      const riderFilter: any = isShopAdmin
        ? { $or: [{ shopIds: { $size: 0 } }, { shopIds: shopId }] }
        : {};

      const Shop = mongoose.models.Shop;
      const [tasks, partners, settings, shops] = await Promise.all([
        DeliveryTask.find(taskFilter).sort({ createdAt: -1 }).limit(150).lean(),
        DeliveryPartner.find(riderFilter).select('-passwordHash').sort({ createdAt: -1 }).lean(),
        getEffectiveDeliverySettings(isShopAdmin ? shopId : 'global'),
        Shop
          ? Shop.find(isShopAdmin ? { id: shopId } : {})
              .select('id name address location latitude longitude phone whatsapp status')
              .lean()
          : Promise.resolve([]),
      ]);

      const stats = {
        totalDeliveries: tasks.length,
        pendingDeliveries: tasks.filter((t: any) =>
          ['Order Confirmed', 'Finding Rider', 'Preparing Order', 'Ready for Pickup'].includes(t.status)
        ).length,
        activeDeliveries: tasks.filter((t: any) =>
          ['Rider Assigned', 'Rider Accepted', 'Picked Up', 'Out for Delivery'].includes(t.status)
        ).length,
        completedDeliveries: tasks.filter((t: any) => t.status === 'Delivered').length,
        cancelledDeliveries: tasks.filter((t: any) => ['Cancelled', 'Delivery Failed'].includes(t.status)).length,
        externalCount: tasks.filter((t: any) => ['shiprocket', 'porter', 'rapido', 'custom', 'demo_external'].includes(t.provider)).length,
        ownCount: tasks.filter((t: any) => t.provider === 'internal').length,
      };

      res.json({
        success: true,
        role: req.user.role,
        shopId: isShopAdmin ? shopId : null,
        stats,
        tasks,
        partners,
        shops,
        settings,
        providers: getProvidersPublicSummary(settings),
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to load delivery dashboard' });
    }
  });

  app.post('/api/admin/delivery/partners', authenticateToken, verifyShopAdmin, async (req: any, res) => {
    try {
      const { name, phone, password, vehicleType, vehicleNumber, shopIds, isActive, isAvailable, isDemo, currentLat, currentLng } =
        req.body || {};
      const phone10 = normalizeMobile10(String(phone || ''));
      if (!name || !phone10 || phone10.length !== 10 || !password) {
        return res.status(400).json({ success: false, error: 'Name, 10-digit phone, and password are required' });
      }
      const exists = await DeliveryPartner.findOne({ phone: phone10 }).lean();
      if (exists) {
        return res.status(409).json({ success: false, error: 'A delivery partner with this phone already exists' });
      }

      const assignedShops =
        req.user.role === 'shopadmin'
          ? [req.user.shopId]
          : Array.isArray(shopIds)
          ? shopIds.filter(Boolean)
          : [];

      const id = `RDR_${Date.now().toString().slice(-6)}_${Math.floor(10 + Math.random() * 90)}`;
      const partner = await DeliveryPartner.create({
        id,
        name: String(name).trim(),
        phone: phone10,
        passwordHash: bcrypt.hashSync(String(password), 10),
        vehicleType: vehicleType || 'Bike',
        vehicleNumber: vehicleNumber || '',
        shopIds: assignedShops,
        isActive: isActive !== false,
        isAvailable: isAvailable !== false,
        isDemo: Boolean(isDemo),
        currentLat: typeof currentLat === 'number' ? currentLat : null,
        currentLng: typeof currentLng === 'number' ? currentLng : null,
      });

      const safe = partner.toObject ? partner.toObject() : partner;
      delete safe.passwordHash;
      res.json({ success: true, partner: safe });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to create rider' });
    }
  });

  app.put('/api/admin/delivery/partners/:id', authenticateToken, verifyShopAdmin, async (req: any, res) => {
    try {
      const existing: any = await DeliveryPartner.findOne({ id: req.params.id });
      if (!existing) return res.status(404).json({ success: false, error: 'Rider not found' });

      if (
        req.user.role === 'shopadmin' &&
        (!Array.isArray(existing.shopIds) || !existing.shopIds.includes(req.user.shopId))
      ) {
        return res.status(403).json({ success: false, error: 'Access denied to this rider' });
      }

      const updates: any = {};
      for (const field of ['name', 'vehicleType', 'vehicleNumber', 'isActive', 'isAvailable']) {
        if (req.body?.[field] !== undefined) updates[field] = req.body[field];
      }
      if (req.body?.phone) updates.phone = normalizeMobile10(String(req.body.phone));
      if (req.body?.password) updates.passwordHash = bcrypt.hashSync(String(req.body.password), 10);
      if (req.user.role === 'superadmin' && Array.isArray(req.body?.shopIds)) {
        updates.shopIds = req.body.shopIds;
      }

      const updated = await DeliveryPartner.findOneAndUpdate(
        { id: req.params.id },
        { $set: updates },
        { new: true }
      )
        .select('-passwordHash')
        .lean();
      res.json({ success: true, partner: updated });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to update rider' });
    }
  });

  app.delete('/api/admin/delivery/partners/:id', authenticateToken, verifyShopAdmin, async (req: any, res) => {
    try {
      const existing: any = await DeliveryPartner.findOne({ id: req.params.id });
      if (!existing) return res.status(404).json({ success: false, error: 'Rider not found' });
      if (
        req.user.role === 'shopadmin' &&
        (!Array.isArray(existing.shopIds) || !existing.shopIds.includes(req.user.shopId))
      ) {
        return res.status(403).json({ success: false, error: 'Access denied' });
      }
      if (existing.activeOrderId) {
        return res.status(400).json({ success: false, error: 'Cannot delete rider with an active delivery order' });
      }
      await DeliveryPartner.deleteOne({ id: req.params.id });
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to delete rider' });
    }
  });

  app.post('/api/admin/delivery/tasks/:orderId/assign', authenticateToken, verifyShopAdmin, async (req: any, res) => {
    try {
      const { orderId } = req.params;
      const { mode, riderId } = req.body || {};
      const Order = mongoose.models.Order;
      const order: any = Order ? await Order.findOne({ id: orderId }).lean() : null;
      if (!order) return res.status(404).json({ success: false, error: 'Order not found' });
      if (req.user.role === 'shopadmin' && !order.shopIds?.includes(req.user.shopId)) {
        return res.status(403).json({ success: false, error: 'Access denied to another shop order' });
      }

      let task = await DeliveryTask.findOne({ orderId });
      if (!task) {
        task = await createOrSyncDeliveryTaskForOrder(order, false);
      }

      if (mode === 'auto') {
        // Clear any failed/unassigned state and trigger hybrid dispatcher
        const updatedTask = await dispatchDeliveryTask(task.id);
        return res.json({ success: true, task: updatedTask });
      }

      if (!riderId) {
        return res.status(400).json({ success: false, error: 'riderId is required for manual assignment' });
      }

      const rider: any = await DeliveryPartner.findOne({ id: riderId }).lean();
      if (!rider) return res.status(404).json({ success: false, error: 'Rider not found' });
      if (
        req.user.role === 'shopadmin' &&
        Array.isArray(rider.shopIds) &&
        rider.shopIds.length > 0 &&
        !rider.shopIds.includes(req.user.shopId)
      ) {
        return res.status(403).json({ success: false, error: 'Rider does not belong to your shop' });
      }

      const assigned = await assignSpecificRiderAtomically(task, riderId, {
        role: req.user.role,
        id: req.user.username || req.user.role,
        note: `Manually assigned by ${req.user.username || 'Admin'}`,
      });
      if (!assigned.success) return res.status(400).json(assigned);
      res.json(assigned);
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Assignment failed' });
    }
  });

  app.post('/api/admin/delivery/tasks/:orderId/status', authenticateToken, verifyShopAdmin, async (req: any, res) => {
    try {
      const task: any = await DeliveryTask.findOne({ orderId: req.params.orderId });
      if (!task) return res.status(404).json({ success: false, error: 'Delivery task not found' });
      if (req.user.role === 'shopadmin' && task.shopId !== req.user.shopId) {
        return res.status(403).json({ success: false, error: 'Access denied' });
      }
      const { status, note } = req.body || {};
      const result = await updateDeliveryTaskStatus(req.params.orderId, status, {
        role: req.user.role,
        id: req.user.username || req.user.role,
        note,
      });
      if (!result.success) return res.status(400).json(result);
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Status update failed' });
    }
  });

  app.put('/api/admin/delivery/settings', authenticateToken, verifyShopAdmin, async (req: any, res) => {
    try {
      const Shop = mongoose.models.Shop;
      const Setting = mongoose.models.Setting;
      const isShopAdmin = req.user.role === 'shopadmin';
      const targetShopId = isShopAdmin ? req.user.shopId : req.body?.shopId || '';

      // 1. Always persist global delivery rules & external providers onto key: 'global' for superadmin
      if (!isShopAdmin) {
        const globalUpdates: any = {};
        for (const f of [
          'radiusKm',
          'defaultDeliveryCharge',
          'freeDeliveryAbove',
          'ownDeliveryEnabled',
          'priorityMode',
          'autoAssignEnabled',
          'bookingTimeoutSeconds',
          'fallbackToOwnOnExternalFail',
          'demoModeEnabled',
        ]) {
          if (req.body?.[f] !== undefined) globalUpdates[f] = req.body[f];
        }
        if (req.body?.providers) {
          globalUpdates.providers = req.body.providers;
        }
        if (!targetShopId || targetShopId === 'global' || targetShopId === 'main-shop') {
          for (const pf of ['pickupLat', 'pickupLng', 'pickupAddress']) {
            if (req.body?.[pf] !== undefined) globalUpdates[pf] = req.body[pf];
          }
        }
        await DeliverySettings.findOneAndUpdate(
          { key: 'global' },
          { $set: { ...globalUpdates, key: 'global', shopId: '' } },
          { upsert: true, new: true }
        );
      }

      // 2. Persist shop-specific pickup settings & Shop coordinates
      if (targetShopId && targetShopId !== 'global') {
        const shopUpdates: any = {};
        for (const f of ['pickupLat', 'pickupLng', 'pickupAddress', 'radiusKm']) {
          if (req.body?.[f] !== undefined) shopUpdates[f] = req.body[f];
        }
        if (Object.keys(shopUpdates).length > 0) {
          await DeliverySettings.findOneAndUpdate(
            { key: `shop:${targetShopId}` },
            { $set: { ...shopUpdates, key: `shop:${targetShopId}`, shopId: targetShopId } },
            { upsert: true, new: true }
          );
        }
        if (req.body?.pickupLat !== undefined && req.body?.pickupLng !== undefined && Shop) {
          await Shop.updateOne(
            { id: targetShopId },
            {
              $set: {
                latitude: String(req.body.pickupLat),
                longitude: String(req.body.pickupLng),
                ...(req.body.pickupAddress ? { address: req.body.pickupAddress } : {}),
              },
            }
          );
        }
      }

      // Sync Website Settings delivery_charge & free_delivery_min_order when global rules updated
      if (!isShopAdmin && req.body?.defaultDeliveryCharge !== undefined && Setting) {
        await Setting.updateOne(
          { key: 'delivery_charge' },
          { $set: { value: String(Math.max(0, Math.round(Number(req.body.defaultDeliveryCharge) || 0))) } },
          { upsert: true }
        );
      }
      if (!isShopAdmin && req.body?.freeDeliveryAbove !== undefined && Setting) {
        await Setting.updateOne(
          { key: 'free_delivery_min_order' },
          { $set: { value: String(Math.max(0, Math.round(Number(req.body.freeDeliveryAbove) || 0))) } },
          { upsert: true }
        );
      }

      const fresh = await getEffectiveDeliverySettings(isShopAdmin ? targetShopId : 'global');
      res.json({ success: true, settings: fresh });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to save settings' });
    }
  });

  app.post('/api/admin/delivery/providers/:key/test', authenticateToken, verifySuperAdmin, async (req, res) => {
    try {
      const adapter = EXTERNAL_PROVIDER_REGISTRY[req.params.key];
      if (!adapter) return res.status(404).json({ success: false, error: 'Provider not found' });
      const env = req.body?.environment === 'production' ? 'production' : 'sandbox';
      const result = await adapter.testConnection(env);
      res.json({ success: result.connected, ...result });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Test failed' });
    }
  });

  app.get('/api/admin/delivery/logs', authenticateToken, verifySuperAdmin, async (req, res) => {
    try {
      const filter: any = {};
      if (req.query?.provider && req.query.provider !== 'all') filter.provider = req.query.provider;
      const logs = await DeliveryApiLog.find(filter).sort({ createdAt: -1 }).limit(100).lean();
      res.json({ success: true, logs });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to fetch API logs' });
    }
  });

  app.post('/api/admin/delivery/demo/step-gps', authenticateToken, verifyShopAdmin, async (req: any, res) => {
    try {
      const settings = await getEffectiveDeliverySettings(req.user.shopId);
      if (!settings.demoModeEnabled) {
        return res.status(400).json({ success: false, error: 'Enable Demo Mode in Delivery Settings first.' });
      }
      const { orderId } = req.body || {};
      const task: any = await DeliveryTask.findOne({ orderId });
      if (!task) return res.status(404).json({ success: false, error: 'Delivery task not found' });
      if (req.user.role === 'shopadmin' && task.shopId !== req.user.shopId) {
        return res.status(403).json({ success: false, error: 'Access denied' });
      }

      const startLat = task.liveLocation?.lat ?? task.pickup?.lat ?? 8.7012;
      const startLng = task.liveLocation?.lng ?? task.pickup?.lng ?? 77.711;
      const destLat = task.drop?.lat ?? startLat + 0.015;
      const destLng = task.drop?.lng ?? startLng + 0.015;

      // Move 30% closer to drop location for clear live DEMO map simulation
      const nextLat = Number((startLat + (destLat - startLat) * 0.35).toFixed(6));
      const nextLng = Number((startLng + (destLng - startLng) * 0.35).toFixed(6));

      if (task.riderId) {
        await updateRiderGpsLocation(task.riderId, nextLat, nextLng, 45, 28);
      } else {
        task.liveLocation = { lat: nextLat, lng: nextLng, updatedAt: new Date() };
        await task.save();
      }
      const fresh = await DeliveryTask.findOne({ orderId }).lean();
      res.json({ success: true, isDemo: true, task: fresh });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Simulation step failed' });
    }
  });
}
