import crypto from 'crypto';
import mongoose from 'mongoose';
import {
  DELIVERY_STATUSES,
  DeliveryPartner,
  DeliveryTask,
  ensureDeliveryDefaults,
  getEffectiveDeliverySettings,
  mapDeliveryStatusToOrderFields,
} from './deliveryModels';
import { evaluateDeliveryServiceability, haversineKm, resolveShopPickupLocation } from './deliveryDistance';
import {
  createDemoExternalBooking,
  EXTERNAL_PROVIDER_REGISTRY,
  ProviderBookingRequest,
} from './deliveryProviders';
import { sendCloudText } from './whatsappCloud';

// ---------- SCOPED REAL-TIME SSE BROADCASTER ----------

const orderSubscribers = new Map<string, Set<any>>();
const adminSubscribers = new Set<{ res: any; role: string; shopId?: string | null }>();

export function addOrderStreamSubscriber(orderId: string, res: any) {
  if (!orderSubscribers.has(orderId)) orderSubscribers.set(orderId, new Set());
  orderSubscribers.get(orderId)!.add(res);
}

export function removeOrderStreamSubscriber(orderId: string, res: any) {
  orderSubscribers.get(orderId)?.delete(res);
}

export function addAdminStreamSubscriber(client: { res: any; role: string; shopId?: string | null }) {
  adminSubscribers.add(client);
}

export function removeAdminStreamSubscriber(client: { res: any; role: string; shopId?: string | null }) {
  adminSubscribers.delete(client);
}

function broadcastDeliveryEvent(shopId: string, orderId: string, payload: any) {
  const line = `data: ${JSON.stringify(payload)}\n\n`;
  if (orderId) {
    const oSubs = orderSubscribers.get(orderId);
    if (oSubs) {
      for (const res of oSubs) {
        try {
          res.write(line);
        } catch {
          oSubs.delete(res);
        }
      }
    }
  }
  const allowedShopIds: string[] = Array.isArray(payload?.shopIds) ? payload.shopIds : [];
  for (const client of adminSubscribers) {
    if (
      client.role === 'superadmin' ||
      shopId === '*' ||
      (client.shopId && (client.shopId === shopId || allowedShopIds.includes(client.shopId)))
    ) {
      try {
        client.res.write(line);
      } catch {
        adminSubscribers.delete(client);
      }
    }
  }
}

// ---------- NOTIFICATION HELPERS ----------

async function notifyAdminAlert(shopId: string, title: string, message: string, type: 'warning' | 'error' | 'info' = 'warning') {
  try {
    const Notif = mongoose.models.Notification;
    if (Notif) {
      await Notif.create({ title, message, type }).catch(() => null);
    }
    const Shop = mongoose.models.Shop;
    const shop: any = Shop ? await Shop.findOne({ id: shopId }).lean().catch(() => null) : null;
    const adminPhone = shop?.whatsapp || shop?.phone || '';
    if (adminPhone) {
      await sendCloudText(adminPhone, `🚨 *${title}*\n\n${message}`, {
        shopId,
        bypassConsentCheck: true,
      }).catch(() => null);
    }
  } catch (err) {
    console.error('[DeliveryNotify] Admin alert error:', err);
  }
}

async function notifyCustomerDeliveryMilestone(task: any, status: string, extra?: string) {
  try {
    const phone = task?.drop?.customerPhone;
    if (!phone) return;
    const riderName = task?.riderName || task?.externalBooking?.driverName || '';
    const riderPhone = task?.riderPhone || task?.externalBooking?.driverPhone || '';
    const trackUrl = task?.externalBooking?.trackingUrl || `https://www.rappanistore.com`;

    const templates: Record<string, string> = {
      'Order Confirmed': `✅ Your order *${task.orderId}* is confirmed! We are arranging instant delivery.`,
      'Rider Assigned': `🛵 Delivery partner *${riderName || 'Assigned'}* has been assigned for your order *${task.orderId}*${
        riderPhone ? ` (Contact: ${riderPhone})` : ''
      }.${task.isDemo ? ' [DEMO]' : ''}`,
      'Picked Up': `📦 Your order *${task.orderId}* has been picked up by ${riderName || 'our delivery partner'}.`,
      'Out for Delivery': `🚀 Order *${task.orderId}* is *Out for Delivery*! Track live: ${trackUrl}`,
      Delivered: `🎉 Order *${task.orderId}* has been *Delivered*! Thank you for shopping with Rappani Store.`,
      'Delivery Failed': `⚠️ Delivery attempt for Order *${task.orderId}* failed${
        extra ? `: ${extra}` : ''
      }. Our team will contact you shortly.`,
    };

    const msg = templates[status];
    if (!msg) return;
    await sendCloudText(phone, msg, { shopId: task.shopId }).catch(() => null);
  } catch (err) {
    console.error('[DeliveryNotify] Customer notification error:', err);
  }
}

// ---------- LEGACY ORDER SYNCHRONIZATION ----------

async function syncTaskToOrder(task: any) {
  try {
    const Order = mongoose.models.Order;
    if (!Order || !task) return;
    const legacy = mapDeliveryStatusToOrderFields(task.status);
    const update: any = {
      $set: {
        deliveryTaskId: task.id,
        deliveryStatus: task.status,
        deliveryProvider: task.provider || 'unassigned',
        deliveryDistanceKm: task.distanceKm,
        deliveryTrackingUrl: task.externalBooking?.trackingUrl || '',
        ...(legacy.status ? { status: legacy.status } : {}),
        ...(legacy.trackingStatus ? { trackingStatus: legacy.trackingStatus } : {}),
      },
    };
    await Order.updateOne({ id: task.orderId }, update);
  } catch (err) {
    console.error('[DeliveryEngine] syncTaskToOrder error:', err);
  }
}

// ---------- ATOMIC RIDER ASSIGNMENT ----------

export async function assignSpecificRiderAtomically(
  task: any,
  riderId: string,
  actor: { role: string; id: string; note?: string } = { role: 'system', id: 'auto' }
): Promise<{ success: boolean; task?: any; rider?: any; error?: string }> {
  // 1. Atomically reserve rider if active, available, and free
  const lockedRider: any = await DeliveryPartner.findOneAndUpdate(
    {
      id: riderId,
      isActive: true,
      isAvailable: true,
      $or: [{ activeOrderId: null }, { activeOrderId: '' }, { activeOrderId: { $exists: false } }],
    },
    { $set: { activeOrderId: task.orderId } },
    { new: true }
  );

  if (!lockedRider) {
    return { success: false, error: 'Rider is offline or already handling another active order' };
  }

  // 2. Atomically bind rider onto task ONLY if no rider is already holding lock
  const lockedTask: any = await DeliveryTask.findOneAndUpdate(
    {
      id: task.id,
      $or: [{ riderId: null }, { riderId: '' }, { riderId: { $exists: false } }],
      status: { $nin: ['Delivered', 'Cancelled'] },
    },
    {
      $set: {
        riderId: lockedRider.id,
        riderName: lockedRider.name,
        riderPhone: lockedRider.phone,
        riderVehicle: `${lockedRider.vehicleType}${lockedRider.vehicleNumber ? ` (${lockedRider.vehicleNumber})` : ''}`,
        provider: 'internal',
        isDemo: Boolean(lockedRider.isDemo),
        status: 'Rider Assigned',
        assignmentLockedAt: new Date(),
        failureReason: '',
        ...(lockedRider.currentLat !== null && lockedRider.currentLng !== null
          ? {
              liveLocation: {
                lat: lockedRider.currentLat,
                lng: lockedRider.currentLng,
                updatedAt: new Date(),
              },
            }
          : {}),
      },
      $push: {
        timeline: {
          status: 'Rider Assigned',
          actorRole: actor.role,
          actorId: actor.id,
          note: actor.note || `Assigned Rappani rider ${lockedRider.name}`,
          timestamp: new Date(),
        },
      },
    },
    { new: true }
  );

  if (!lockedTask) {
    // Race lost: release rider lock immediately
    await DeliveryPartner.updateOne({ id: lockedRider.id, activeOrderId: task.orderId }, { $set: { activeOrderId: null } });
    return { success: false, error: 'Order was already assigned to another rider' };
  }

  await syncTaskToOrder(lockedTask);
  broadcastDeliveryEvent(lockedTask.shopId, lockedTask.orderId, {
    type: 'delivery_status',
    orderId: lockedTask.orderId,
    task: lockedTask,
  });
  await notifyCustomerDeliveryMilestone(lockedTask, 'Rider Assigned');

  return { success: true, task: lockedTask, rider: lockedRider };
}

export async function assignNearestAvailableRider(
  task: any,
  settings?: any
): Promise<{ success: boolean; task?: any; rider?: any; reason?: string }> {
  const effSettings = settings || (await getEffectiveDeliverySettings(task.shopId));
  if (effSettings.ownDeliveryEnabled === false) {
    return { success: false, reason: 'Own delivery boys disabled in settings' };
  }

  const demoAllowed = Boolean(effSettings.demoModeEnabled);
  const query: any = {
    isActive: true,
    isAvailable: true,
    $or: [{ activeOrderId: null }, { activeOrderId: '' }, { activeOrderId: { $exists: false } }],
    id: { $nin: task.rejectedRiderIds || [] },
  };
  if (!demoAllowed) {
    query.isDemo = { $ne: true };
  }

  const candidates: any[] = await DeliveryPartner.find(query).lean();
  const shopScoped = candidates.filter(
    (r) => !Array.isArray(r.shopIds) || r.shopIds.length === 0 || r.shopIds.includes(task.shopId)
  );

  if (shopScoped.length === 0) {
    return { success: false, reason: 'No active available Rappani delivery partner right now' };
  }

  const pickupPoint =
    typeof task.pickup?.lat === 'number' && typeof task.pickup?.lng === 'number'
      ? { lat: task.pickup.lat, lng: task.pickup.lng }
      : null;

  shopScoped.sort((a, b) => {
    // Prefer real riders over demo riders if both exist
    if (Boolean(a.isDemo) !== Boolean(b.isDemo)) return a.isDemo ? 1 : -1;
    if (!pickupPoint) return 0;
    const da =
      typeof a.currentLat === 'number' && typeof a.currentLng === 'number'
        ? haversineKm({ lat: a.currentLat, lng: a.currentLng }, pickupPoint)
        : 999;
    const db =
      typeof b.currentLat === 'number' && typeof b.currentLng === 'number'
        ? haversineKm({ lat: b.currentLat, lng: b.currentLng }, pickupPoint)
        : 999;
    return da - db;
  });

  for (const candidate of shopScoped) {
    const attempt = await assignSpecificRiderAtomically(task, candidate.id, {
      role: 'system',
      id: 'auto-nearest',
      note: candidate.isDemo ? 'DEMO auto-assigned simulated rider' : 'Auto-assigned nearest available rider',
    });
    if (attempt.success) return attempt;
  }

  return { success: false, reason: 'All available riders were claimed concurrently' };
}

// ---------- HYBRID DISPATCH ENGINE ----------

async function attemptExternalBooking(task: any, settings: any): Promise<{
  success: boolean;
  task?: any;
  errors: string[];
}> {
  const errors: string[] = [];
  const providersCfg = settings?.providers || {};
  const enabledKeys = ['shiprocket', 'porter', 'rapido'].filter((k) => providersCfg[k]?.enabled);

  if (enabledKeys.length === 0 && !settings?.demoModeEnabled) {
    return { success: false, errors: ['No external delivery provider enabled'] };
  }

  if (
    typeof task.pickup?.lat !== 'number' ||
    typeof task.pickup?.lng !== 'number' ||
    typeof task.drop?.lat !== 'number' ||
    typeof task.drop?.lng !== 'number'
  ) {
    return { success: false, errors: ['Pickup or drop coordinates missing for external API booking'] };
  }

  const OrderModel = mongoose.models.Order;
  const orderDoc: any = OrderModel ? await OrderModel.findOne({ id: task.orderId }).lean().catch(() => null) : null;
  const orderTotal = Number(orderDoc?.totalAmount || task.deliveryCharge || 100);

  const bookingReq: ProviderBookingRequest = {
    orderId: task.orderId,
    taskId: task.id,
    shopId: task.shopId,
    pickup: {
      name: task.pickup.shopName || 'Rappani Store',
      phone: task.pickup.phone || '',
      address: task.pickup.address || 'Tirunelveli',
      lat: task.pickup.lat,
      lng: task.pickup.lng,
    },
    drop: {
      name: task.drop.customerName || 'Customer',
      phone: task.drop.customerPhone || '',
      email: orderDoc?.shippingAddress?.email || '',
      address: task.drop.address || 'Tirunelveli',
      pincode: task.drop.pincode || '627001',
      lat: task.drop.lat,
      lng: task.drop.lng,
    },
    isCod: Boolean(task.isCod),
    codAmount: task.isCod ? orderTotal : 0,
    orderTotal,
    environment: 'sandbox',
    timeoutMs: Number(settings?.bookingTimeoutSeconds || 45) * 1000,
  };

  for (const key of enabledKeys) {
    const adapter = EXTERNAL_PROVIDER_REGISTRY[key];
    if (!adapter) continue;
    const env = providersCfg[key]?.environment === 'production' ? 'production' : 'sandbox';
    const result = await adapter.createBooking({ ...bookingReq, environment: env });
    if (result.ok) {
      const updated = await DeliveryTask.findOneAndUpdate(
        { id: task.id, status: { $nin: ['Delivered', 'Cancelled'] } },
        {
          $set: {
            provider: key,
            isDemo: false,
            status: 'Rider Assigned',
            riderName: result.driverName || adapter.displayName,
            riderPhone: result.driverPhone || '',
            externalBooking: {
              provider: key,
              externalOrderId: result.externalOrderId || '',
              trackingUrl: result.trackingUrl || '',
              status: result.status || 'Rider Assigned',
              driverName: result.driverName || '',
              driverPhone: result.driverPhone || '',
              vehicleNumber: result.vehicleNumber || '',
              etaText: result.etaText || '',
              fareEstimate: result.fareEstimate || 0,
            },
            assignmentLockedAt: new Date(),
          },
          $push: {
            timeline: {
              status: 'Rider Assigned',
              actorRole: 'external_api',
              actorId: key,
              note: `External booking confirmed via ${adapter.displayName} (${result.externalOrderId})`,
              timestamp: new Date(),
            },
          },
        },
        { new: true }
      );
      await syncTaskToOrder(updated);
      broadcastDeliveryEvent(task.shopId, task.orderId, {
        type: 'delivery_status',
        orderId: task.orderId,
        task: updated,
      });
      await notifyCustomerDeliveryMilestone(updated, 'Rider Assigned');
      return { success: true, task: updated, errors };
    }
    errors.push(`${adapter.displayName}: ${result.error || 'Booking failed'}`);
  }

  // If external booking failed AND Demo Mode + Simulated External fallback is requested cleanly
  if (settings?.demoModeEnabled && settings?.priorityMode === 'external_first' && errors.length > 0) {
    // Let own DEMO rider handle fallback first if fallbackToOwnOnExternalFail is true; only use demo_external if user toggled external provider in Demo Mode and no own riders
  }

  return { success: false, errors };
}

export async function dispatchDeliveryTask(taskOrOrderId: string): Promise<any> {
  const task: any = await DeliveryTask.findOne({
    $or: [{ id: taskOrOrderId }, { orderId: taskOrOrderId }],
  });
  if (!task) throw new Error('Delivery task not found');

  // Guard against duplicate booking when already assigned or completed
  if (task.riderId || task.externalBooking?.externalOrderId || ['Delivered', 'Cancelled'].includes(task.status)) {
    return task;
  }

  const settings = await getEffectiveDeliverySettings(task.shopId);
  task.status = 'Finding Rider';
  task.timeline.push({
    status: 'Finding Rider',
    actorRole: 'system',
    actorId: 'dispatcher',
    note: `Dispatch started (Priority: ${settings.priorityMode})`,
    timestamp: new Date(),
  });
  await task.save();
  await syncTaskToOrder(task);

  if (settings.priorityMode === 'manual' || settings.autoAssignEnabled === false) {
    await notifyAdminAlert(
      task.shopId,
      `Manual Delivery Assignment Needed (${task.orderId})`,
      `Order ${task.orderId} is ready for manual rider assignment in Delivery Hub.`,
      'info'
    );
    return task;
  }

  if (settings.priorityMode === 'external_first') {
    const extRes = await attemptExternalBooking(task, settings);
    if (extRes.success && extRes.task) return extRes.task;

    if (extRes.errors.length > 0) {
      await notifyAdminAlert(
        task.shopId,
        `External Booking Failed (${task.orderId})`,
        `${extRes.errors.join(' | ')}${settings.fallbackToOwnOnExternalFail ? ' — Falling back to Rappani Own Riders.' : ''}`,
        'warning'
      );
    }

    if (settings.fallbackToOwnOnExternalFail !== false) {
      const ownRes = await assignNearestAvailableRider(task, settings);
      if (ownRes.success && ownRes.task) return ownRes.task;
    }

    // Optional DEMO external booking ONLY when Demo Mode enabled and external provider enabled
    if (settings.demoModeEnabled && (settings.providers?.shiprocket?.enabled || settings.providers?.porter?.enabled || settings.providers?.rapido?.enabled)) {
      const demoExt = createDemoExternalBooking({
        orderId: task.orderId,
        taskId: task.id,
        shopId: task.shopId,
        pickup: {
          name: task.pickup?.shopName || 'Rappani Store',
          phone: task.pickup?.phone || '',
          address: task.pickup?.address || '',
          lat: Number(task.pickup?.lat || 0),
          lng: Number(task.pickup?.lng || 0),
        },
        drop: {
          name: task.drop?.customerName || '',
          phone: task.drop?.customerPhone || '',
          address: task.drop?.address || '',
          lat: Number(task.drop?.lat || 0),
          lng: Number(task.drop?.lng || 0),
        },
        isCod: Boolean(task.isCod),
        codAmount: 0,
        environment: 'sandbox',
        timeoutMs: 5000,
      });
      const updated = await DeliveryTask.findOneAndUpdate(
        { id: task.id },
        {
          $set: {
            provider: 'demo_external',
            isDemo: true,
            status: 'Rider Assigned',
            riderName: demoExt.driverName,
            riderPhone: demoExt.driverPhone,
            externalBooking: {
              provider: 'demo_external',
              externalOrderId: demoExt.externalOrderId,
              trackingUrl: '',
              status: 'Rider Assigned',
              driverName: demoExt.driverName,
              driverPhone: demoExt.driverPhone,
              vehicleNumber: demoExt.vehicleNumber,
              etaText: demoExt.etaText,
            },
          },
          $push: {
            timeline: {
              status: 'Rider Assigned',
              actorRole: 'demo',
              actorId: 'demo_external',
              note: 'DEMO simulated external partner assigned',
              timestamp: new Date(),
            },
          },
        },
        { new: true }
      );
      await syncTaskToOrder(updated);
      return updated;
    }
  } else if (settings.priorityMode === 'own_first') {
    const ownRes = await assignNearestAvailableRider(task, settings);
    if (ownRes.success && ownRes.task) return ownRes.task;

    const extRes = await attemptExternalBooking(task, settings);
    if (extRes.success && extRes.task) return extRes.task;
  }

  // Final fallback: Save clear failure diagnostics and alert Admin for manual assignment
  const diagReason =
    settings.priorityMode === 'external_first'
      ? 'External booking not enabled/failed and 0 own delivery boys available.'
      : 'No active available delivery partner or external provider succeeded.';
  await DeliveryTask.updateOne({ id: task.id }, { $set: { failureReason: diagReason } });

  await notifyAdminAlert(
    task.shopId,
    `No Rider Available (${task.orderId})`,
    `Automatic dispatch could not find an available rider for Order ${task.orderId}. Reason: ${diagReason}`,
    'warning'
  );
  return DeliveryTask.findOne({ id: task.id });
}

export async function createOrSyncDeliveryTaskForOrder(
  order: any,
  triggerAutoAssign = true
): Promise<any> {
  await ensureDeliveryDefaults();
  if (!order || order.deliveryMethod === 'pickup') return null;

  const existing = await DeliveryTask.findOne({ orderId: order.id });
  if (existing) return existing;

  const shopId = order.shopIds?.[0] || 'main-shop';
  const pickup = await resolveShopPickupLocation(shopId);
  const itemsSubtotal =
    Array.isArray(order.items) && order.items.length > 0
      ? order.items.reduce((sum: number, i: any) => {
          const unitPrice = Number(i?.product?.price ?? i?.effectivePrice ?? i?.price ?? 0);
          const qty = Math.max(1, Number(i?.quantity || 1));
          return sum + unitPrice * qty;
        }, 0)
      : Number(order.totalAmount || 0);
  const serviceability = await evaluateDeliveryServiceability({
    shopId,
    shippingAddress: order.shippingAddress,
    allowGeocode: true,
    orderAmount: itemsSubtotal,
  });

  const addrText =
    typeof order.shippingAddress === 'string'
      ? order.shippingAddress
      : order.shippingAddress?.addressText ||
        `${order.shippingAddress?.houseNo || ''} ${order.shippingAddress?.street || ''}, ${
          order.shippingAddress?.area || order.shippingAddress?.city || 'Tirunelveli'
        } ${order.shippingAddress?.pincode || ''}`.trim();

  const taskId = `DLV_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
  let created: any;
  try {
    created = await DeliveryTask.create({
      id: taskId,
      orderId: order.id,
      shopId,
      deliveryMode: 'hybrid_auto',
      provider: 'unassigned',
      status: 'Order Confirmed',
      pickup: pickup
        ? {
            shopId: pickup.shopId,
            shopName: pickup.shopName,
            address: pickup.address,
            lat: pickup.lat,
            lng: pickup.lng,
            phone: pickup.phone,
          }
        : { shopId, shopName: 'Rappani Store', address: 'Tirunelveli' },
      drop: {
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        address: addrText,
        pincode: order.shippingAddress?.pincode || '',
        lat: serviceability.drop?.lat ?? null,
        lng: serviceability.drop?.lng ?? null,
      },
      distanceKm: serviceability.distanceKm,
      distanceMethod: serviceability.distanceMethod,
      etaMinutes: serviceability.etaMinutes,
      deliveryCharge: Number(serviceability.deliveryCharge || 0),
      paymentMethod: order.paymentMethod || 'Cash on Delivery',
      paymentStatus: order.paymentStatus || 'Pending',
      isCod: String(order.paymentMethod || '').toLowerCase().includes('cash'),
      timeline: [
        {
          status: 'Order Confirmed',
          actorRole: 'system',
          actorId: 'checkout',
          note: `Delivery task created (${serviceability.distanceKm ?? 'N/A'} KM)`,
          timestamp: new Date(),
        },
      ],
    });
  } catch (err: any) {
    if (err?.code === 11000) {
      return DeliveryTask.findOne({ orderId: order.id });
    }
    throw err;
  }

  await syncTaskToOrder(created);
  await notifyCustomerDeliveryMilestone(created, 'Order Confirmed');

  if (triggerAutoAssign) {
    return dispatchDeliveryTask(created.id);
  }
  return created;
}

export async function riderRespondToTask(
  taskIdOrOrderId: string,
  riderId: string,
  decision: 'accept' | 'reject',
  reason?: string
): Promise<{ success: boolean; task?: any; error?: string }> {
  const task: any = await DeliveryTask.findOne({
    $or: [{ id: taskIdOrOrderId }, { orderId: taskIdOrOrderId }],
  });
  if (!task) return { success: false, error: 'Delivery task not found' };
  if (task.riderId !== riderId) {
    return { success: false, error: 'Not authorized: this delivery is not assigned to you' };
  }

  if (decision === 'accept') {
    task.status = 'Rider Accepted';
    task.timeline.push({
      status: 'Rider Accepted',
      actorRole: 'rider',
      actorId: riderId,
      note: 'Delivery partner accepted assignment',
      timestamp: new Date(),
    });
    await task.save();
    await syncTaskToOrder(task);
    broadcastDeliveryEvent(task.shopId, task.orderId, { type: 'delivery_status', orderId: task.orderId, task });
    return { success: true, task };
  }

  // Reject cleanly: release rider lock and notify admin + attempt reassignment
  await DeliveryPartner.updateOne({ id: riderId, activeOrderId: task.orderId }, { $set: { activeOrderId: null } });
  const updated = await DeliveryTask.findOneAndUpdate(
    { id: task.id, riderId },
    {
      $set: {
        riderId: null,
        riderName: '',
        riderPhone: '',
        riderVehicle: '',
        status: 'Finding Rider',
      },
      $addToSet: { rejectedRiderIds: riderId },
      $push: {
        timeline: {
          status: 'Finding Rider',
          actorRole: 'rider',
          actorId: riderId,
          note: `Rider rejected task: ${reason || 'Unavailable'}`,
          timestamp: new Date(),
        },
      },
    },
    { new: true }
  );

  await syncTaskToOrder(updated);
  await notifyAdminAlert(
    task.shopId,
    `Rider Rejected Order (${task.orderId})`,
    `Rider ${riderId} rejected Order ${task.orderId}${reason ? ` (${reason})` : ''}. Attempting reassignment.`,
    'warning'
  );

  const reassigned = await assignNearestAvailableRider(updated);
  return { success: true, task: reassigned.task || updated };
}

export async function updateDeliveryTaskStatus(
  taskIdOrOrderId: string,
  nextStatus: string,
  actor: { role: string; id: string; note?: string }
): Promise<{ success: boolean; task?: any; error?: string }> {
  if (!DELIVERY_STATUSES.includes(nextStatus as any)) {
    return { success: false, error: `Invalid delivery status: ${nextStatus}` };
  }

  const task: any = await DeliveryTask.findOne({
    $or: [{ id: taskIdOrOrderId }, { orderId: taskIdOrOrderId }],
  });
  if (!task) return { success: false, error: 'Delivery task not found' };

  if (actor.role === 'rider' && task.riderId !== actor.id) {
    return { success: false, error: 'Forbidden: task belongs to another rider' };
  }

  // Handle external cancellation if task was booked externally and cancelled
  if (nextStatus === 'Cancelled' && task.externalBooking?.externalOrderId && !task.isDemo) {
    const adapter = EXTERNAL_PROVIDER_REGISTRY[task.externalBooking.provider];
    if (adapter) {
      await adapter.cancelBooking(task.externalBooking.externalOrderId, 'sandbox').catch(() => null);
    }
  }

  task.status = nextStatus;
  if (nextStatus === 'Delivery Failed' && actor.note) {
    task.failureReason = actor.note;
  }
  task.timeline.push({
    status: nextStatus,
    actorRole: actor.role,
    actorId: actor.id,
    note: actor.note || '',
    timestamp: new Date(),
  });
  await task.save();

  // Release active rider & stop GPS tracking when terminal status is reached
  const isTerminal = ['Delivered', 'Cancelled', 'Delivery Failed'].includes(nextStatus);
  if (isTerminal && task.riderId) {
    await DeliveryPartner.updateOne(
      { id: task.riderId, activeOrderId: task.orderId },
      {
        $set: { activeOrderId: null },
        ...(nextStatus === 'Delivered' ? { $inc: { totalDeliveries: 1 } } : {}),
      }
    );
  }

  await syncTaskToOrder(task);
  broadcastDeliveryEvent(task.shopId, task.orderId, {
    type: 'delivery_status',
    orderId: task.orderId,
    task,
  });

  if (nextStatus === 'Delivery Failed') {
    await notifyAdminAlert(
      task.shopId,
      `Delivery Failed (${task.orderId})`,
      `Order ${task.orderId} delivery failed${actor.note ? `: ${actor.note}` : ''}.`,
      'error'
    );
  }
  await notifyCustomerDeliveryMilestone(task, nextStatus, actor.note);

  return { success: true, task };
}

export async function updateRiderGpsLocation(
  riderId: string,
  lat: number,
  lng: number,
  heading?: number | null,
  speed?: number | null
): Promise<{ success: boolean; activeOrderId?: string | null; trackingActive: boolean; lat?: number; lng?: number }> {
  const now = new Date();
  const rider: any = await DeliveryPartner.findOneAndUpdate(
    { id: riderId },
    { $set: { currentLat: lat, currentLng: lng, lastLocationAt: now } },
    { new: true }
  );
  if (!rider) return { success: false, trackingActive: false };

  const riderScope = Array.isArray(rider.shopIds) && rider.shopIds.length > 0 ? rider.shopIds[0] : '*';

  if (!rider.activeOrderId) {
    broadcastDeliveryEvent(riderScope, '', {
      type: 'delivery_location',
      riderId: rider.id,
      shopIds: rider.shopIds || [],
      liveLocation: { lat, lng, heading: heading ?? null, speed: speed ?? null, updatedAt: now },
    });
    return { success: true, activeOrderId: null, trackingActive: false, lat, lng };
  }

  const task: any = await DeliveryTask.findOne({ orderId: rider.activeOrderId });
  if (!task || ['Delivered', 'Cancelled', 'Delivery Failed'].includes(task.status)) {
    broadcastDeliveryEvent(riderScope, '', {
      type: 'delivery_location',
      riderId: rider.id,
      shopIds: rider.shopIds || [],
      liveLocation: { lat, lng, heading: heading ?? null, speed: speed ?? null, updatedAt: now },
    });
    return { success: true, activeOrderId: null, trackingActive: false, lat, lng };
  }

  task.liveLocation = {
    lat,
    lng,
    heading: typeof heading === 'number' ? heading : null,
    speed: typeof speed === 'number' ? speed : null,
    updatedAt: now,
  };
  await task.save();

  broadcastDeliveryEvent(task.shopId, task.orderId, {
    type: 'delivery_location',
    orderId: task.orderId,
    liveLocation: task.liveLocation,
    riderId: rider.id,
  });

  return { success: true, activeOrderId: task.orderId, trackingActive: true, lat, lng };
}
