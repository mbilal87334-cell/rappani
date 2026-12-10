import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bike,
  CheckCircle2,
  Compass,
  LogOut,
  MapPin,
  Navigation,
  Package,
  Phone,
  Power,
  RefreshCw,
  ShieldCheck,
  Store,
  XCircle,
} from 'lucide-react';
import { toast, Toaster } from 'react-hot-toast';
import { MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { API_BASE } from '../App';

function MapAutoCenter({ center }: { center: [number, number] }) {
  const map = useMap();
  useEffect(() => {
    if (Number.isFinite(center[0]) && Number.isFinite(center[1])) {
      map.setView(center);
    }
  }, [center[0], center[1], map]);
  return null;
}

const riderPinIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-green.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
});

const destPinIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-red.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
});

export default function DeliveryPortal() {
  const [token, setToken] = useState<string>(() => localStorage.getItem('rappani_rider_token') || '');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  const [rider, setRider] = useState<any>(null);
  const [activeTask, setActiveTask] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const [gpsEnabled, setGpsEnabled] = useState(false);
  const [lastGpsAt, setLastGpsAt] = useState<string>('');
  const [gpsError, setGpsError] = useState<string>('');
  const [gpsBusy, setGpsBusy] = useState(false);
  const [riderCoords, setRiderCoords] = useState<{ lat: number; lng: number; accuracy?: number } | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const pingIntervalRef = useRef<number | null>(null);

  const riderFetch = async (path: string, options: RequestInit = {}) => {
    const res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...(options.headers || {}),
      },
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 || res.status === 403) {
      if (data.error?.toLowerCase().includes('token')) {
        localStorage.removeItem('rappani_rider_token');
        setToken('');
      }
    }
    return { ok: res.ok, data };
  };

  const loadRiderState = async () => {
    if (!token) return;
    setLoading(true);
    const { ok, data } = await riderFetch('/delivery/rider/me');
    setLoading(false);
    if (ok && data?.success) {
      setRider(data.rider);
      setActiveTask(data.activeTask);
      setHistory(data.history || []);
      if (
        typeof data.rider?.currentLat === 'number' &&
        typeof data.rider?.currentLng === 'number' &&
        !riderCoords
      ) {
        setRiderCoords({ lat: data.rider.currentLat, lng: data.rider.currentLng });
      }
    }
  };

  useEffect(() => {
    if (token) {
      loadRiderState();
      const t = setInterval(loadRiderState, 8000);
      return () => clearInterval(t);
    }
  }, [token]);

  const sendCoordsToServer = async (pos: GeolocationPosition) => {
    const { latitude, longitude, heading, speed, accuracy } = pos.coords;
    setRiderCoords({
      lat: latitude,
      lng: longitude,
      accuracy: typeof accuracy === 'number' ? Math.round(accuracy) : undefined,
    });
    setGpsError('');
    const { ok, data } = await riderFetch('/delivery/rider/location', {
      method: 'POST',
      body: JSON.stringify({
        lat: latitude,
        lng: longitude,
        heading: heading ?? null,
        speed: speed ?? null,
      }),
    });
    if (ok) {
      setLastGpsAt(new Date().toLocaleTimeString('en-IN'));
      setRider((prev: any) => (prev ? { ...prev, currentLat: latitude, currentLng: longitude } : prev));
    } else {
      setGpsError(data?.error || 'Could not save GPS location to server');
    }
  };

  const captureAndSendGps = (showToast = false) => {
    if (!token) return;
    if (!navigator.geolocation) {
      const msg = 'Geolocation is not supported in this browser.';
      setGpsError(msg);
      if (showToast) toast.error(msg);
      setGpsEnabled(false);
      return;
    }
    if (window.location.protocol !== 'https:' && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
      const msg = 'GPS requires HTTPS. Please open https://www.rappanistore.com/delivery';
      setGpsError(msg);
      if (showToast) toast.error(msg);
      setGpsEnabled(false);
      return;
    }

    setGpsBusy(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        setGpsBusy(false);
        await sendCoordsToServer(pos);
        if (showToast) toast.success('Live GPS shared!');
      },
      (err) => {
        if (err.code === 1) {
          setGpsBusy(false);
          const msg = 'Location permission denied! Tap the lock icon next to the URL and Allow Location access.';
          setGpsError(msg);
          if (showToast) toast.error(msg);
          setGpsEnabled(false);
          return;
        }
        // Retry once with standard network/Wi-Fi accuracy on indoor timeout/unavailable
        navigator.geolocation.getCurrentPosition(
          async (posFallback) => {
            setGpsBusy(false);
            await sendCoordsToServer(posFallback);
            if (showToast) toast.success('Live GPS shared!');
          },
          (err2) => {
            setGpsBusy(false);
            const msg = err2.code === 1
              ? 'Location permission denied! Allow Location access in browser settings.'
              : 'Waiting for GPS signal... Turn ON phone Location/GPS and try outdoors.';
            setGpsError(msg);
            if (showToast) toast.error(msg);
          },
          { enableHighAccuracy: false, maximumAge: 60000, timeout: 15000 }
        );
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 8000 }
    );
  };

  // Stream live GPS whenever rider enables Share GPS (both while waiting Online and during active deliveries)
  useEffect(() => {
    const clearTrackers = () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      if (pingIntervalRef.current !== null) {
        window.clearInterval(pingIntervalRef.current);
        pingIntervalRef.current = null;
      }
    };

    if (!token || !gpsEnabled) {
      clearTrackers();
      return;
    }

    captureAndSendGps(false);

    if (navigator.geolocation) {
      watchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          void sendCoordsToServer(pos);
        },
        (err) => {
          if (err.code === 1) {
            setGpsError('Location permission denied! Allow Location in browser settings.');
            toast.error('Location permission denied');
            setGpsEnabled(false);
          } else {
            setGpsError('Weak GPS signal — retrying automatically...');
          }
        },
        { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 }
      );
    }

    pingIntervalRef.current = window.setInterval(() => {
      captureAndSendGps(false);
    }, 15000);

    return clearTrackers;
  }, [token, gpsEnabled, activeTask?.id, activeTask?.status]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoggingIn(true);
    try {
      const res = await fetch(`${API_BASE}/delivery/rider/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, password }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data.error || 'Login failed');
        return;
      }
      localStorage.setItem('rappani_rider_token', data.token);
      setToken(data.token);
      setRider(data.rider);
      toast.success(`Welcome ${data.rider.name}!`);
    } catch {
      toast.error('Network error logging in');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleToggleAvailability = async () => {
    if (!rider) return;
    const { ok, data } = await riderFetch('/delivery/rider/availability', {
      method: 'POST',
      body: JSON.stringify({ isAvailable: !rider.isAvailable }),
    });
    if (ok) {
      setRider(data.rider);
      toast.success(data.rider.isAvailable ? 'You are now Online' : 'You are now Offline');
    }
  };

  const handleRespond = async (decision: 'accept' | 'reject') => {
    if (!activeTask) return;
    let reason = '';
    if (decision === 'reject') {
      reason = window.prompt('Optional rejection reason:') || 'Rider unavailable';
    }
    const { ok, data } = await riderFetch(`/delivery/rider/tasks/${activeTask.id}/respond`, {
      method: 'POST',
      body: JSON.stringify({ decision, reason }),
    });
    if (ok) {
      toast.success(decision === 'accept' ? 'Order Accepted!' : 'Order rejected and reassigned');
      if (decision === 'accept') setGpsEnabled(true);
      loadRiderState();
    } else {
      toast.error(data.error || 'Failed to respond');
    }
  };

  const handleUpdateStatus = async (status: string) => {
    if (!activeTask) return;
    let note = '';
    if (status === 'Delivery Failed') {
      note = window.prompt('Enter reason why delivery failed:') || 'Customer unavailable';
    }
    const { ok, data } = await riderFetch(`/delivery/rider/tasks/${activeTask.id}/status`, {
      method: 'POST',
      body: JSON.stringify({ status, note }),
    });
    if (ok) {
      toast.success(`Status updated: ${status}`);
      if (['Delivered', 'Cancelled', 'Delivery Failed'].includes(status)) {
        setGpsEnabled(false);
      }
      loadRiderState();
    } else {
      toast.error(data.error || 'Update failed');
    }
  };

  const handleLogout = () => {
    setGpsEnabled(false);
    localStorage.removeItem('rappani_rider_token');
    setToken('');
    setRider(null);
    setActiveTask(null);
  };

  if (!token) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4">
        <Toaster position="top-center" />
        <div className="w-full max-w-sm bg-slate-900 border border-white/10 rounded-3xl p-6 space-y-5 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
              <Bike size={24} />
            </div>
            <div>
              <h1 className="font-bold text-lg">Rappani Delivery Partner</h1>
              <p className="text-xs text-slate-400">Tirunelveli 10 KM Instant Fleet Portal</p>
            </div>
          </div>

          <form onSubmit={handleLogin} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Registered Mobile Number</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="10-digit mobile number"
                required
                className="w-full px-4 py-3 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                required
                className="w-full px-4 py-3 bg-slate-800 border border-slate-700 rounded-xl text-sm text-white outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <button
              type="submit"
              disabled={loggingIn}
              className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 rounded-xl font-bold text-sm transition-colors"
            >
              {loggingIn ? 'Signing in...' : 'Sign In as Rider'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 pb-12">
      <Toaster position="top-center" />
      <header className="bg-slate-900 text-white px-4 py-4 sticky top-0 z-30 shadow-md">
        <div className="max-w-lg mx-auto flex items-center justify-between gap-3">
          <div>
            <div className="font-bold text-sm flex items-center gap-1.5">
              <Bike size={16} className="text-emerald-400" />
              {rider?.name || 'Rider'}
              {rider?.isDemo && (
                <span className="px-1.5 py-0.5 text-[10px] bg-amber-400 text-slate-950 font-bold rounded">DEMO</span>
              )}
            </div>
            <div className="text-[11px] text-slate-400">{rider?.vehicleType} • {rider?.phone}</div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleToggleAvailability}
              className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 ${
                rider?.isAvailable ? 'bg-emerald-500 text-white' : 'bg-slate-700 text-slate-300'
              }`}
            >
              <Power size={12} /> {rider?.isAvailable ? 'Online' : 'Offline'}
            </button>
            <button onClick={handleLogout} className="p-2 bg-slate-800 rounded-full text-slate-300 hover:text-white">
              <LogOut size={15} />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-lg mx-auto p-4 space-y-5">
        {/* GPS Consent & Live Pin Card */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Compass size={20} className={gpsEnabled ? 'text-emerald-600 animate-spin' : 'text-slate-400'} />
              <div className="min-w-0">
                <div className="font-bold text-xs text-slate-900">Live GPS Location Sharing</div>
                <div className="text-[11px] text-slate-500">
                  {gpsEnabled
                    ? `Live GPS ON${lastGpsAt ? ` • Last ping ${lastGpsAt}` : ' • Getting fix...'}`
                    : riderCoords
                    ? `Paused • Last known: ${riderCoords.lat.toFixed(4)}, ${riderCoords.lng.toFixed(4)}`
                    : 'Tap Share GPS and allow phone Location access'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => captureAndSendGps(true)}
                disabled={gpsBusy}
                className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100"
              >
                {gpsBusy ? 'Locating...' : 'Ping Now'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !gpsEnabled;
                  setGpsEnabled(next);
                  if (next) toast.success('Starting live GPS...');
                  else toast('GPS sharing stopped');
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold ${
                  gpsEnabled ? 'bg-emerald-600 text-white' : 'bg-slate-900 text-white'
                }`}
              >
                {gpsEnabled ? 'Stop GPS' : 'Share GPS'}
              </button>
            </div>
          </div>

          {gpsError && (
            <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-[11px] font-semibold text-amber-800 flex items-start gap-2">
              <AlertTriangle size={14} className="shrink-0 mt-0.5 text-amber-600" />
              <span>{gpsError}</span>
            </div>
          )}

          {riderCoords && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] text-slate-600 bg-slate-50 px-3 py-1.5 rounded-lg">
                <span>
                  📍 Your Pin: <strong className="font-mono">{riderCoords.lat.toFixed(5)}, {riderCoords.lng.toFixed(5)}</strong>
                </span>
                {riderCoords.accuracy && <span>±{riderCoords.accuracy}m</span>}
              </div>
              {!activeTask && (
                <div className="h-36 rounded-xl overflow-hidden border border-slate-200">
                  <MapContainer
                    center={[riderCoords.lat, riderCoords.lng]}
                    zoom={15}
                    className="h-full w-full"
                  >
                    <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                    <MapAutoCenter center={[riderCoords.lat, riderCoords.lng]} />
                    <Marker position={[riderCoords.lat, riderCoords.lng]} icon={riderPinIcon}>
                      <Popup>🛵 Your Live GPS Location</Popup>
                    </Marker>
                  </MapContainer>
                </div>
              )}
            </div>
          )}

          <p className="text-[10px] text-slate-400">
            Browser geolocation sends GPS pings while this page stays open and GPS is enabled (auto-stops when delivery completes). Continuous locked-screen background tracking requires a native mobile app.
          </p>
        </div>

        {/* Active Assignment */}
        {!activeTask ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2 shadow-sm">
            <Package size={36} className="mx-auto text-slate-300" />
            <div className="font-bold text-slate-800">No Active Order Assigned</div>
            <p className="text-xs text-slate-500">Keep status Online to automatically receive nearby Tirunelveli orders.</p>
            <button onClick={loadRiderState} className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 mt-2">
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh Jobs
            </button>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-indigo-200 p-5 shadow-md space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-bold uppercase text-indigo-600">Active Delivery</span>
                <h2 className="text-lg font-black text-slate-900">Order #{activeTask.orderId}</h2>
              </div>
              <span className="px-3 py-1 bg-indigo-50 text-indigo-800 text-xs font-bold rounded-full">
                {activeTask.status}
              </span>
            </div>

            <div className="bg-slate-50 rounded-xl p-3.5 space-y-2 text-xs">
              <div className="flex items-start gap-2">
                <Store size={14} className="text-indigo-600 mt-0.5 shrink-0" />
                <div>
                  <span className="font-bold">Pickup:</span> {activeTask.pickup?.shopName} ({activeTask.pickup?.address})
                </div>
              </div>
              <div className="flex items-start gap-2">
                <MapPin size={14} className="text-red-600 mt-0.5 shrink-0" />
                <div>
                  <span className="font-bold">Drop ({activeTask.distanceKm} KM):</span> {activeTask.drop?.customerName} — {activeTask.drop?.address}
                </div>
              </div>
              <div className="flex items-center justify-between pt-1">
                <a href={`tel:${activeTask.drop?.customerPhone}`} className="inline-flex items-center gap-1 font-bold text-emerald-700">
                  <Phone size={13} /> Call {activeTask.drop?.customerPhone}
                </a>
                {activeTask.drop?.lat && activeTask.drop?.lng && (
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${activeTask.drop.lat},${activeTask.drop.lng}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-bold text-blue-600"
                  >
                    <Navigation size={13} /> Navigate
                  </a>
                )}
              </div>
            </div>

            {activeTask.drop?.lat && activeTask.drop?.lng && (
              <div className="h-48 rounded-xl overflow-hidden border border-slate-200">
                <MapContainer
                  center={[Number(activeTask.drop.lat), Number(activeTask.drop.lng)]}
                  zoom={13}
                  className="h-full w-full"
                >
                  <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                  <Marker position={[Number(activeTask.drop.lat), Number(activeTask.drop.lng)]} icon={destPinIcon}>
                    <Popup>📍 Customer Drop</Popup>
                  </Marker>
                  {(riderCoords || (activeTask.liveLocation?.lat && activeTask.liveLocation?.lng)) && (
                    <Marker
                      position={[
                        Number(riderCoords?.lat ?? activeTask.liveLocation.lat),
                        Number(riderCoords?.lng ?? activeTask.liveLocation.lng),
                      ]}
                      icon={riderPinIcon}
                    >
                      <Popup>🛵 Your Live GPS</Popup>
                    </Marker>
                  )}
                </MapContainer>
              </div>
            )}

            {activeTask.status === 'Rider Assigned' ? (
              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={() => handleRespond('accept')}
                  className="py-3 bg-emerald-600 text-white rounded-xl font-bold text-sm"
                >
                  Accept Order
                </button>
                <button
                  onClick={() => handleRespond('reject')}
                  className="py-3 bg-red-50 text-red-700 border border-red-200 rounded-xl font-bold text-sm"
                >
                  Reject
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {['Preparing Order', 'Ready for Pickup', 'Picked Up', 'Out for Delivery', 'Delivered', 'Delivery Failed'].map(
                  (st) => (
                    <button
                      key={st}
                      onClick={() => handleUpdateStatus(st)}
                      className={`py-2.5 px-2 rounded-xl text-xs font-bold border ${
                        st === 'Delivered'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : st === 'Delivery Failed'
                          ? 'bg-red-50 text-red-700 border-red-200'
                          : 'bg-slate-900 text-white border-slate-900'
                      }`}
                    >
                      {st}
                    </button>
                  )
                )}
              </div>
            )}
          </div>
        )}

        {/* Recent History */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
          <h3 className="font-bold text-sm text-slate-900">Recent Completed Deliveries ({history.length})</h3>
          {history.length === 0 ? (
            <p className="text-xs text-slate-400">No completed deliveries yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {history.map((h) => (
                <div key={h.id} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-bold">#{h.orderId}</div>
                    <div className="text-slate-500">{h.drop?.customerName}</div>
                  </div>
                  <span className="font-bold text-emerald-700">{h.status}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
