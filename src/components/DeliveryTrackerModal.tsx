import React, { useEffect, useState } from 'react';
import {
  Bike,
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  Phone,
  RefreshCw,
  Store,
  Truck,
  X,
} from 'lucide-react';
import { MapContainer, Marker, Polyline, Popup, TileLayer } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { API_BASE } from '../App';

const pickupMarker = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-blue.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
});

const riderMarker = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-green.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
});

const dropMarker = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-red.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
});

const TRACKING_STEPS = [
  'Order Confirmed',
  'Finding Rider',
  'Rider Assigned',
  'Rider Accepted',
  'Preparing Order',
  'Ready for Pickup',
  'Picked Up',
  'Out for Delivery',
  'Delivered',
];

export default function DeliveryTrackerModal({
  orderId,
  customerPhone,
  onClose,
}: {
  orderId: string;
  customerPhone: string;
  onClose: () => void;
}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchTracking = async () => {
    try {
      const token = localStorage.getItem('rappani_customer_token') || '';
      const res = await fetch(
        `${API_BASE}/delivery/track/${encodeURIComponent(orderId)}?phone=${encodeURIComponent(
          customerPhone
        )}`,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error || 'Could not load tracking');
      } else {
        setData(json);
        setError('');
      }
    } catch {
      setError('Network error fetching delivery tracking');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTracking();
    const token = localStorage.getItem('rappani_customer_token') || '';
    const streamUrl = `${API_BASE}/delivery/stream/${encodeURIComponent(orderId)}?phone=${encodeURIComponent(
      customerPhone
    )}${token ? `&token=${encodeURIComponent(token)}` : ''}`;
    const es = new EventSource(streamUrl);
    es.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (msg.type === 'delivery_location' && msg.liveLocation) {
          setData((prev: any) =>
            prev?.task
              ? { ...prev, task: { ...prev.task, liveLocation: msg.liveLocation } }
              : prev
          );
        } else if (msg.type === 'delivery_status') {
          fetchTracking();
        }
      } catch {
        // ignore parse errors
      }
    };
    return () => es.close();
  }, [orderId, customerPhone]);

  const task = data?.task;
  const activeStepIdx = task ? TRACKING_STEPS.indexOf(task.status) : 0;
  const mapCenter: [number, number] = task?.liveLocation?.lat
    ? [Number(task.liveLocation.lat), Number(task.liveLocation.lng)]
    : task?.drop?.lat
    ? [Number(task.drop.lat), Number(task.drop.lng)]
    : task?.pickup?.lat
    ? [Number(task.pickup.lat), Number(task.pickup.lng)]
    : [8.7012, 77.711];

  return (
    <div className="fixed inset-0 z-[120] bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white w-full max-w-2xl rounded-3xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
          <div>
            <h3 className="font-black text-base sm:text-lg text-primary flex items-center gap-2">
              <Truck className="w-5 h-5 text-gold-600" />
              Track Order #{orderId}
              {task?.isDemo && (
                <span className="px-2 py-0.5 text-[10px] font-bold bg-amber-100 text-amber-800 rounded-full">DEMO</span>
              )}
            </h3>
            <p className="text-xs text-neutral-500">Live Tirunelveli Hybrid Delivery Updates</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={fetchTracking} className="p-2 rounded-full bg-neutral-100 hover:bg-neutral-200">
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button onClick={onClose} className="p-2 rounded-full bg-neutral-100 hover:bg-neutral-200">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {error ? (
            <div className="p-4 bg-red-50 text-red-700 text-xs font-semibold rounded-xl">{error}</div>
          ) : loading ? (
            <div className="py-12 text-center text-sm text-neutral-400">Loading live delivery tracking...</div>
          ) : !task ? (
            <div className="p-5 bg-neutral-50 rounded-2xl space-y-2 text-sm">
              <div className="font-bold text-primary">Status: {data?.trackingStatus || data?.orderStatus}</div>
              <p className="text-xs text-neutral-500">
                {data?.deliveryMethod === 'pickup'
                  ? 'This is a Store Pickup order. Visit the store once Packed.'
                  : 'Delivery partner assignment will appear here once dispatch begins.'}
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="bg-neutral-50 p-3 rounded-xl">
                  <div className="text-neutral-400 font-semibold">Current Status</div>
                  <div className="font-black text-primary mt-0.5">{task.status}</div>
                </div>
                <div className="bg-neutral-50 p-3 rounded-xl">
                  <div className="text-neutral-400 font-semibold">Partner</div>
                  <div className="font-bold uppercase text-indigo-700 mt-0.5">{task.provider}</div>
                </div>
                <div className="bg-neutral-50 p-3 rounded-xl">
                  <div className="text-neutral-400 font-semibold">Distance / Fee</div>
                  <div className="font-bold text-primary mt-0.5">
                    {task.distanceKm ? `${task.distanceKm} KM` : 'N/A'} • ₹{task.deliveryCharge}
                  </div>
                </div>
                <div className="bg-neutral-50 p-3 rounded-xl">
                  <div className="text-neutral-400 font-semibold">Estimated Time</div>
                  <div className="font-bold text-emerald-700 mt-0.5 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    {task.etaMinutes ? `${task.etaMinutes} mins` : 'Live update'}
                  </div>
                </div>
              </div>

              {task.rider?.name && (
                <div className="bg-emerald-50 border border-emerald-200 p-3.5 rounded-2xl flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-full bg-emerald-600 text-white flex items-center justify-center">
                      <Bike className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="font-bold text-emerald-950">{task.rider.name}</div>
                      <div className="text-emerald-700">{task.rider.vehicle || 'Delivery Partner'}</div>
                    </div>
                  </div>
                  {task.rider.phone && (
                    <a
                      href={`tel:${task.rider.phone}`}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-600 text-white rounded-full font-bold"
                    >
                      <Phone className="w-3.5 h-3.5" /> Call Rider
                    </a>
                  )}
                </div>
              )}

              {task.externalTrackingUrl && (
                <a
                  href={task.externalTrackingUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white text-xs font-bold rounded-xl"
                >
                  Open External Partner Tracking <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}

              {/* Live Map */}
              {(task.pickup?.lat || task.drop?.lat || task.liveLocation?.lat) && (
                <div className="h-60 rounded-2xl overflow-hidden border border-neutral-200">
                  <MapContainer center={mapCenter} zoom={13} className="h-full w-full">
                    <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                    {task.pickup?.lat && task.pickup?.lng && (
                      <Marker position={[Number(task.pickup.lat), Number(task.pickup.lng)]} icon={pickupMarker}>
                        <Popup>🏪 Pickup: {task.pickup.shopName}</Popup>
                      </Marker>
                    )}
                    {task.liveLocation?.lat && task.liveLocation?.lng && (
                      <Marker position={[Number(task.liveLocation.lat), Number(task.liveLocation.lng)]} icon={riderMarker}>
                        <Popup>🛵 Delivery Partner{task.isDemo ? ' [DEMO]' : ''}</Popup>
                      </Marker>
                    )}
                    {task.drop?.lat && task.drop?.lng && (
                      <Marker position={[Number(task.drop.lat), Number(task.drop.lng)]} icon={dropMarker}>
                        <Popup>📍 Delivery Address</Popup>
                      </Marker>
                    )}
                    {task.pickup?.lat && task.drop?.lat && (
                      <Polyline
                        positions={[
                          [Number(task.pickup.lat), Number(task.pickup.lng)],
                          ...(task.liveLocation?.lat && task.liveLocation?.lng
                            ? [[Number(task.liveLocation.lat), Number(task.liveLocation.lng)] as [number, number]]
                            : []),
                          [Number(task.drop.lat), Number(task.drop.lng)],
                        ]}
                        pathOptions={{ color: '#059669', weight: 3, dashArray: '5 5' }}
                      />
                    )}
                  </MapContainer>
                </div>
              )}

              {/* 11-step progression */}
              <div className="space-y-1.5 pt-2">
                <div className="text-xs font-bold text-neutral-500 uppercase">Delivery Progress</div>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                  {TRACKING_STEPS.map((step, i) => {
                    const reached = activeStepIdx >= i;
                    return (
                      <div
                        key={step}
                        className={`p-2 rounded-xl text-[10px] font-bold flex items-center gap-1 border ${
                          reached
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                            : 'bg-neutral-50 border-neutral-200 text-neutral-400'
                        }`}
                      >
                        <CheckCircle2 className="w-3 h-3 shrink-0" />
                        <span className="truncate">{step}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
