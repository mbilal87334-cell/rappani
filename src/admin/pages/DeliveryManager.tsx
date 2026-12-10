import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bike,
  CheckCircle,
  Copy,
  ExternalLink,
  Link2,
  MapPin,
  MessageCircle,
  Navigation,
  Plus,
  Power,
  RefreshCw,
  Save,
  Settings,
  ShieldCheck,
  Trash2,
  Truck,
  Users,
  XCircle,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import { MapContainer, Marker, Popup, Polyline, TileLayer, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { API_BASE } from '../../App';

const DELIVERY_STATUS_LIST = [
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
];

const shopIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-blue.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
});

const riderIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-green.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
});

const dropIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-red.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
});

function safeCoord(v: any, min: number, max: number): number | null {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

class SafeMapWrapper extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  declare props: Readonly<{ children: React.ReactNode }>;
  declare state: { hasError: boolean };
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="h-full w-full flex flex-col items-center justify-center bg-gray-50 text-xs text-gray-500 p-4 text-center">
          Map preview unavailable right now. You can still enter Latitude &amp; Longitude manually above and save.
        </div>
      );
    }
    return this.props.children;
  }
}

function PickupCoordinatePicker({
  onPick,
}: {
  onPick: (lat: number, lng: number) => void;
}) {
  useMapEvents({
    click(e) {
      onPick(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
    },
  });
  return null;
}

type Tab = 'overview' | 'partners' | 'providers' | 'settings' | 'livemap';

export default function DeliveryManager() {
  const [activeTab, setActiveTab] = useState<Tab>('overview');
  const [loading, setLoading] = useState(true);
  const [dashboard, setDashboard] = useState<any>(null);
  const [apiLogs, setApiLogs] = useState<any[]>([]);
  const [role, setRole] = useState<'superadmin' | 'shopadmin'>('superadmin');

  // Partner CRUD state
  const [showRiderForm, setShowRiderForm] = useState(false);
  const [editingRiderId, setEditingRiderId] = useState<string | null>(null);
  const [riderForm, setRiderForm] = useState({
    name: '',
    phone: '',
    password: '',
    vehicleType: 'Bike',
    vehicleNumber: '',
    shopIds: [] as string[],
    isActive: true,
    isAvailable: true,
    isDemo: false,
  });

  const DEFAULT_SETTINGS_FORM = {
    radiusKm: 10,
    defaultDeliveryCharge: 30,
    freeDeliveryAbove: 0,
    ownDeliveryEnabled: true,
    priorityMode: 'external_first',
    autoAssignEnabled: true,
    bookingTimeoutSeconds: 45,
    fallbackToOwnOnExternalFail: true,
    demoModeEnabled: false,
    pickupLat: '',
    pickupLng: '',
    pickupAddress: '',
    providers: {
      porter: { enabled: false, environment: 'sandbox', supportsCod: false },
      shiprocket: { enabled: false, environment: 'production', supportsCod: false },
      rapido: { enabled: false, environment: 'sandbox', supportsCod: false },
    },
  };

  // Settings Form state (initialized with defaults so settings tab never stays blank)
  const [settingsForm, setSettingsForm] = useState<any>(DEFAULT_SETTINGS_FORM);
  const hasLoadedSettingsRef = React.useRef(false);
  const [dashboardError, setDashboardError] = useState<string>('');
  const [selectedPickupShopId, setSelectedPickupShopId] = useState<string>('main-shop');
  const [savingSettings, setSavingSettings] = useState(false);

  // Manual assign dropdown selection per orderId
  const [manualRiderPick, setManualRiderPick] = useState<Record<string, string>>({});
  const [lastCreatedRider, setLastCreatedRider] = useState<{ name: string; phone: string; password: string } | null>(null);

  const getToken = () => localStorage.getItem('adminToken') || '';

  const apiJson = async (path: string, options: RequestInit = {}) => {
    try {
      const res = await fetch(`${API_BASE}${path}`, {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${getToken()}`,
          ...(options.headers || {}),
        },
      });
      const data = await res.json().catch(() => ({}));
      return { ok: res.ok, status: res.status, data };
    } catch (err: any) {
      return { ok: false, status: 0, data: { error: err?.message || 'Network error' } };
    }
  };

  const loadDashboard = async (forceSettingsSync = false) => {
    const { ok, status, data } = await apiJson('/admin/delivery/dashboard');
    if (ok && data?.success) {
      setDashboardError('');
      setDashboard(data);
      setRole(data.role || 'superadmin');
      if ((!hasLoadedSettingsRef.current || forceSettingsSync) && data.settings) {
        setSettingsForm({
          ...DEFAULT_SETTINGS_FORM,
          ...data.settings,
          providers: {
            ...DEFAULT_SETTINGS_FORM.providers,
            ...(data.settings.providers || {}),
          },
        });
        hasLoadedSettingsRef.current = true;
      }
      if (data.shopId) {
        setSelectedPickupShopId(data.shopId);
      } else if (Array.isArray(data.shops) && data.shops.length > 0 && !data.shops.some((s: any) => s.id === selectedPickupShopId)) {
        setSelectedPickupShopId(data.shops[0].id);
      }
    } else {
      setDashboardError(
        status === 401 || status === 403
          ? 'Session expired or unauthorized. Please log out and log in again to Admin Panel.'
          : data?.error || 'Could not reach server (may be waking up). Click Refresh to retry.'
      );
    }
    setLoading(false);
  };

  const loadApiLogs = async () => {
    if (role !== 'superadmin') return;
    const { ok, data } = await apiJson('/admin/delivery/logs');
    if (ok && data?.logs) setApiLogs(data.logs);
  };

  useEffect(() => {
    loadDashboard();
    const token = getToken();
    if (!token) return;

    const es = new EventSource(`${API_BASE}/admin/delivery/stream?token=${encodeURIComponent(token)}`);
    es.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (msg.type === 'delivery_location' && msg.riderId && msg.liveLocation) {
          setDashboard((prev: any) => {
            if (!prev) return prev;
            const partners = (prev.partners || []).map((p: any) =>
              p.id === msg.riderId
                ? {
                    ...p,
                    currentLat: msg.liveLocation.lat,
                    currentLng: msg.liveLocation.lng,
                    lastLocationAt: msg.liveLocation.updatedAt || new Date().toISOString(),
                  }
                : p
            );
            const tasks = msg.orderId
              ? (prev.tasks || []).map((t: any) =>
                  t.orderId === msg.orderId ? { ...t, liveLocation: msg.liveLocation } : t
                )
              : prev.tasks;
            return { ...prev, partners, tasks };
          });
        } else if (msg.type === 'delivery_status') {
          loadDashboard();
        }
      } catch {
        // ignore parse noise
      }
    };
    return () => es.close();
  }, []);

  useEffect(() => {
    if (activeTab === 'providers') loadApiLogs();
  }, [activeTab, role]);

  const handleShopPickupChange = (shopId: string) => {
    setSelectedPickupShopId(shopId);
    const shop = (dashboard?.shops || []).find((s: any) => s.id === shopId);
    if (shop) {
      setSettingsForm((prev: any) => ({
        ...prev,
        pickupLat: shop.latitude ? Number(shop.latitude) : prev?.pickupLat || '',
        pickupLng: shop.longitude ? Number(shop.longitude) : prev?.pickupLng || '',
        pickupAddress: shop.address || prev?.pickupAddress || '',
      }));
    }
  };

  const handleSaveRider = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = editingRiderId
      ? `/admin/delivery/partners/${editingRiderId}`
      : '/admin/delivery/partners';
    const method = editingRiderId ? 'PUT' : 'POST';
    const payload: any = { ...riderForm };
    if (editingRiderId && !payload.password) delete payload.password;

    const { ok, data } = await apiJson(url, {
      method,
      body: JSON.stringify(payload),
    });
    if (ok) {
      toast.success(editingRiderId ? 'Rider updated' : 'Delivery partner added!');
      if (!editingRiderId) {
        setLastCreatedRider({
          name: payload.name,
          phone: payload.phone,
          password: payload.password,
        });
      }
      setShowRiderForm(false);
      setEditingRiderId(null);
      setRiderForm({
        name: '',
        phone: '',
        password: '',
        vehicleType: 'Bike',
        vehicleNumber: '',
        shopIds: [],
        isActive: true,
        isAvailable: true,
        isDemo: false,
      });
      loadDashboard();
    } else {
      toast.error(data.error || 'Failed to save rider');
    }
  };

  const handleSpawnDemoRider = async () => {
    const suffix = String(Date.now()).slice(-4);
    const { ok, data } = await apiJson('/admin/delivery/partners', {
      method: 'POST',
      body: JSON.stringify({
        name: `DEMO Rider ${suffix}`,
        phone: `99990${suffix}`.slice(0, 10).padEnd(10, '1'),
        password: 'demo1234',
        vehicleType: 'Bike',
        vehicleNumber: `TN 72 DM ${suffix}`,
        isActive: true,
        isAvailable: true,
        isDemo: true,
        currentLat: Number(settingsForm?.pickupLat || 8.7012) + 0.002,
        currentLng: Number(settingsForm?.pickupLng || 77.711) + 0.002,
      }),
    });
    if (ok) {
      toast.success('Simulated DEMO rider added (Login pass: demo1234)');
      loadDashboard();
    } else {
      toast.error(data.error || 'Could not spawn demo rider');
    }
  };

  const handleToggleRiderActive = async (rider: any) => {
    const { ok } = await apiJson(`/admin/delivery/partners/${rider.id}`, {
      method: 'PUT',
      body: JSON.stringify({ isActive: !rider.isActive }),
    });
    if (ok) {
      toast.success(rider.isActive ? 'Rider deactivated' : 'Rider activated');
      loadDashboard();
    }
  };

  const handleDeleteRider = async (riderId: string) => {
    const { ok, data } = await apiJson(`/admin/delivery/partners/${riderId}`, { method: 'DELETE' });
    if (ok) {
      toast.success('Rider deleted');
      loadDashboard();
    } else {
      toast.error(data.error || 'Delete failed');
    }
  };

  const handleAssignTask = async (orderId: string, mode: 'auto' | 'manual', riderId?: string) => {
    const { ok, data } = await apiJson(`/admin/delivery/tasks/${orderId}/assign`, {
      method: 'POST',
      body: JSON.stringify({ mode, riderId }),
    });
    if (ok) {
      toast.success(`Delivery updated (${data.task?.status || 'Assigned'})`);
      loadDashboard();
    } else {
      toast.error(data.error || 'Assignment failed');
    }
  };

  const handleUpdateTaskStatus = async (orderId: string, status: string) => {
    const { ok, data } = await apiJson(`/admin/delivery/tasks/${orderId}/status`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    });
    if (ok) {
      toast.success(`Status updated to ${status}`);
      loadDashboard();
    } else {
      toast.error(data.error || 'Status update failed');
    }
  };

  const handleSaveSettings = async (e?: React.FormEvent, overrideSettings?: any) => {
    if (e) e.preventDefault();
    const payloadToSave = overrideSettings || settingsForm;
    if (!payloadToSave) return;
    setSavingSettings(true);
    const { ok, data } = await apiJson('/admin/delivery/settings', {
      method: 'PUT',
      body: JSON.stringify({
        ...payloadToSave,
        shopId: selectedPickupShopId,
      }),
    });
    setSavingSettings(false);
    if (ok) {
      if (data?.settings) {
        setSettingsForm({
          ...DEFAULT_SETTINGS_FORM,
          ...data.settings,
          providers: {
            ...DEFAULT_SETTINGS_FORM.providers,
            ...(data.settings.providers || {}),
          },
        });
      }
      toast.success('Delivery settings & providers saved!');
      loadDashboard(true);
    } else {
      toast.error(data.error || 'Failed to save settings');
    }
  };

  const handleTestProvider = async (key: string, environment: string) => {
    const { data } = await apiJson(`/admin/delivery/providers/${key}/test`, {
      method: 'POST',
      body: JSON.stringify({ environment }),
    });
    if (data.connected) toast.success(data.message);
    else toast.error(data.message || 'Provider test failed');
    loadApiLogs();
  };

  const handleDemoGpsStep = async (orderId: string) => {
    const { ok, data } = await apiJson('/admin/delivery/demo/step-gps', {
      method: 'POST',
      body: JSON.stringify({ orderId }),
    });
    if (ok) {
      toast.success('Simulated DEMO rider GPS step moved');
      loadDashboard();
    } else {
      toast.error(data.error || 'Failed to simulate GPS');
    }
  };

  const stats = dashboard?.stats || {};
  const tasks: any[] = dashboard?.tasks || [];
  const partners: any[] = dashboard?.partners || [];
  const shops: any[] = dashboard?.shops || [];
  const providers: any[] =
    Array.isArray(dashboard?.providers) && dashboard.providers.length > 0
      ? dashboard.providers
      : [
          { key: 'shiprocket', displayName: 'Shiprocket / Quick Delivery API', enabled: false, environment: 'production', configured: false, supportsCod: false },
          { key: 'porter', displayName: 'Porter Delivery API', enabled: false, environment: 'sandbox', configured: false, supportsCod: false },
          { key: 'rapido', displayName: 'Rapido Business API', enabled: false, environment: 'sandbox', configured: false, supportsCod: false },
        ];

  const activeMapCenter: [number, number] = [
    safeCoord(settingsForm?.pickupLat, -90, 90) ?? safeCoord(shops[0]?.latitude, -90, 90) ?? 8.7012,
    safeCoord(settingsForm?.pickupLng, -180, 180) ?? safeCoord(shops[0]?.longitude, -180, 180) ?? 77.711,
  ];
  const formPickupLat = safeCoord(settingsForm?.pickupLat, -90, 90);
  const formPickupLng = safeCoord(settingsForm?.pickupLng, -180, 180);

  return (
    <div className="max-w-6xl mx-auto pb-12 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 tracking-tight flex items-center gap-2.5">
            <Truck className="w-7 h-7 text-indigo-600" />
            Hybrid Instant Delivery Hub
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            10 KM Radius Dispatch • External Partners (Shiprocket / Porter / Rapido) + Rappani Own Delivery Fleet + Live GPS Map.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <a
            href="/delivery"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-semibold hover:bg-indigo-100"
          >
            <Bike size={14} /> Rider Portal <ExternalLink size={12} />
          </a>
          <button
            onClick={() => loadDashboard(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-gray-200 rounded-xl text-xs font-semibold text-gray-700 hover:bg-gray-50 shadow-sm"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>
      </div>

      {dashboardError && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl flex items-center justify-between gap-3 text-xs text-red-800">
          <span><strong>Warning:</strong> {dashboardError}</span>
          <button
            onClick={loadDashboard}
            className="px-3 py-1 bg-red-600 text-white rounded-lg font-bold shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {dashboard?.settings?.demoModeEnabled && (
        <div className="p-3.5 bg-amber-50 border border-amber-300 rounded-xl flex items-center justify-between gap-3 text-xs text-amber-900">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle size={16} className="text-amber-600 shrink-0" />
            <span>
              DEMO MODE ACTIVE: Simulated riders &amp; DEMO GPS tracking are enabled for testing and are clearly tagged [DEMO].
            </span>
          </div>
          <button
            onClick={() => setActiveTab('settings')}
            className="px-3 py-1 bg-amber-600 text-white rounded-lg font-bold shrink-0"
          >
            Configure
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {[
          { id: 'overview', label: 'Dashboard & Dispatch', icon: Activity },
          { id: 'partners', label: `Delivery Boys (${partners.length})`, icon: Bike },
          ...(role === 'superadmin' ? [{ id: 'providers', label: 'External APIs & Logs', icon: Link2 }] : []),
          { id: 'settings', label: 'Radius & Pickup Settings', icon: Settings },
          { id: 'livemap', label: 'Live Fleet Map', icon: MapPin },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as Tab)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-all ${
                active
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-50'
              }`}
            >
              <Icon size={15} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: DASHBOARD & DISPATCH */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            {[
              { label: 'Total', value: stats.totalDeliveries ?? 0, color: 'text-gray-900' },
              { label: 'Pending', value: stats.pendingDeliveries ?? 0, color: 'text-amber-600' },
              { label: 'Active', value: stats.activeDeliveries ?? 0, color: 'text-blue-600' },
              { label: 'Completed', value: stats.completedDeliveries ?? 0, color: 'text-emerald-600' },
              { label: 'Cancelled / Fail', value: stats.cancelledDeliveries ?? 0, color: 'text-red-600' },
              { label: 'External API', value: stats.externalCount ?? 0, color: 'text-purple-600' },
              { label: 'Own Riders', value: stats.ownCount ?? 0, color: 'text-indigo-600' },
            ].map((card) => (
              <div key={card.label} className="bg-white p-3.5 rounded-xl border border-gray-200 shadow-sm">
                <div className="text-[11px] font-medium text-gray-500">{card.label}</div>
                <div className={`text-2xl font-bold mt-1 ${card.color}`}>{card.value}</div>
              </div>
            ))}
          </div>

          <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
            <div className="p-4 border-b border-gray-100 flex items-center justify-between">
              <h2 className="font-semibold text-gray-900">Delivery Tasks &amp; Dispatch Queue</h2>
              <span className="text-xs text-gray-500">
                Radius: <strong>{dashboard?.settings?.radiusKm || 10} KM</strong> • Priority:{' '}
                <strong>{dashboard?.settings?.priorityMode || 'external_first'}</strong>
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 text-gray-500 uppercase">
                  <tr>
                    <th className="px-4 py-3">Order / Shop</th>
                    <th className="px-4 py-3">Customer Drop</th>
                    <th className="px-4 py-3">Distance / Fee</th>
                    <th className="px-4 py-3">Provider / Rider</th>
                    <th className="px-4 py-3">Delivery Status</th>
                    <th className="px-4 py-3">Dispatch Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {tasks.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-gray-400">
                        No Home Delivery tasks yet. Place a Home Delivery order to trigger dispatch.
                      </td>
                    </tr>
                  )}
                  {tasks.map((t) => (
                    <tr key={t.id} className="hover:bg-gray-50">
                      <td className="px-4 py-3">
                        <div className="font-bold text-gray-900">#{t.orderId}</div>
                        <div className="text-[11px] text-gray-500">{t.pickup?.shopName || t.shopId}</div>
                        {t.isDemo && (
                          <span className="inline-block mt-0.5 px-1.5 py-0.5 text-[10px] font-bold bg-amber-100 text-amber-800 rounded">
                            DEMO
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 max-w-[200px]">
                        <div className="font-semibold text-gray-800">{t.drop?.customerName}</div>
                        <div className="text-[11px] text-gray-500 truncate">{t.drop?.address}</div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-semibold">{t.distanceKm != null ? `${t.distanceKm} KM` : 'N/A'}</div>
                        <div className="text-[11px] text-gray-500">₹{t.deliveryCharge} • {t.isCod ? 'COD' : 'Prepaid'}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold uppercase text-indigo-700">{t.provider}</div>
                        <div className="text-[11px] text-gray-600">{t.riderName || 'Unassigned'}</div>
                        {t.provider === 'unassigned' && t.failureReason && (
                          <div className="text-[10px] text-amber-700 max-w-[180px] leading-tight mt-0.5">
                            {t.failureReason}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={t.status}
                          onChange={(e) => handleUpdateTaskStatus(t.orderId, e.target.value)}
                          className="px-2 py-1 border border-gray-200 rounded-lg text-xs font-semibold bg-white"
                        >
                          {DELIVERY_STATUS_LIST.map((st) => (
                            <option key={st} value={st}>{st}</option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => handleAssignTask(t.orderId, 'auto')}
                            className="px-2.5 py-1 bg-indigo-50 text-indigo-700 font-semibold rounded-lg hover:bg-indigo-100 whitespace-nowrap"
                          >
                            Auto Dispatch
                          </button>
                          <select
                            value={manualRiderPick[t.orderId] || ''}
                            onChange={(e) => setManualRiderPick({ ...manualRiderPick, [t.orderId]: e.target.value })}
                            className="px-2 py-1 border border-gray-200 rounded-lg text-xs max-w-[120px]"
                          >
                            <option value="">Pick Rider...</option>
                            {partners
                              .filter((p) => p.isActive)
                              .map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name}{p.isDemo ? ' [DEMO]' : ''}
                                </option>
                              ))}
                          </select>
                          {manualRiderPick[t.orderId] && (
                            <button
                              onClick={() => handleAssignTask(t.orderId, 'manual', manualRiderPick[t.orderId])}
                              className="px-2 py-1 bg-gray-900 text-white rounded-lg font-semibold"
                            >
                              Assign
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: DELIVERY PARTNERS CRUD */}
      {activeTab === 'partners' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold text-gray-900">Rappani Own Delivery Fleet</h2>
            <div className="flex items-center gap-2">
              {dashboardError && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl flex items-center justify-between gap-3 text-xs text-red-800">
          <span><strong>Warning:</strong> {dashboardError}</span>
          <button
            onClick={loadDashboard}
            className="px-3 py-1 bg-red-600 text-white rounded-lg font-bold shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {dashboard?.settings?.demoModeEnabled && (
                <button
                  onClick={handleSpawnDemoRider}
                  className="inline-flex items-center gap-1.5 px-3 py-2 bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold rounded-xl"
                >
                  <Plus size={14} /> Add Simulated DEMO Rider
                </button>
              )}
              <button
                onClick={() => {
                  setEditingRiderId(null);
                  setShowRiderForm(!showRiderForm);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-gray-900 text-white text-xs font-semibold rounded-xl"
              >
                <Plus size={14} /> Add Delivery Boy
              </button>
            </div>
          </div>

          {/* Delivery Boy Portal Link & GPS Setup Guide */}
          <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1 text-xs">
              <div className="font-bold text-indigo-950 flex items-center gap-1.5">
                <Navigation size={14} className="text-indigo-600" />
                Delivery Boy Login &amp; Live GPS Portal:{' '}
                <code className="bg-white px-2 py-0.5 rounded border border-indigo-200 font-mono text-[11px]">
                  {typeof window !== 'undefined' ? `${window.location.origin}/delivery` : '/delivery'}
                </code>
              </div>
              <p className="text-indigo-800">
                1. Add delivery boy below → 2. Open <strong>/delivery</strong> on the rider&apos;s phone → 3. Sign in with mobile &amp; password → 4. Tap <strong>Share GPS</strong> &amp; Allow Location.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const link = `${window.location.origin}/delivery`;
                  navigator.clipboard?.writeText(link);
                  toast.success('Rider Portal link copied!');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white text-indigo-800 border border-indigo-200 rounded-lg text-xs font-semibold hover:bg-indigo-100"
              >
                <Copy size={13} /> Copy Link
              </button>
              <a
                href="/delivery"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-xs font-semibold hover:bg-indigo-700"
              >
                <ExternalLink size={13} /> Open Portal
              </a>
            </div>
          </div>

          {lastCreatedRider && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="text-emerald-950">
                <strong>✅ {lastCreatedRider.name} added!</strong> Send login link to rider ({lastCreatedRider.phone}) so they can open <code>/delivery</code> and tap <strong>Share GPS</strong>.
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={`https://wa.me/91${lastCreatedRider.phone.replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(
                    `Hello ${lastCreatedRider.name}! Welcome to Rappani Delivery Fleet.\n\n1. Open Rider Portal: ${window.location.origin}/delivery\n2. Mobile: ${lastCreatedRider.phone}\n3. Password: ${lastCreatedRider.password}\n\nAfter login, tap "Share GPS" and Allow Location to receive orders.`
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 text-white rounded-lg font-bold"
                >
                  <MessageCircle size={13} /> Send on WhatsApp
                </a>
                <button
                  type="button"
                  onClick={() => setLastCreatedRider(null)}
                  className="px-2.5 py-1.5 bg-white border border-emerald-200 rounded-lg text-emerald-800 font-semibold"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {showRiderForm && (
            <form onSubmit={handleSaveRider} className="bg-white border border-gray-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-3 shadow-sm">
              <input
                placeholder="Full Name *"
                value={riderForm.name}
                onChange={(e) => setRiderForm({ ...riderForm, name: e.target.value })}
                required
                className="px-3 py-2 border border-gray-200 rounded-lg text-sm"
              />
              <input
                placeholder="10-Digit Mobile Number *"
                value={riderForm.phone}
                onChange={(e) => setRiderForm({ ...riderForm, phone: e.target.value })}
                required
                className="px-3 py-2 border border-gray-200 rounded-lg text-sm"
              />
              <input
                type="password"
                placeholder={editingRiderId ? 'New Password (optional)' : 'Rider Login Password *'}
                value={riderForm.password}
                onChange={(e) => setRiderForm({ ...riderForm, password: e.target.value })}
                required={!editingRiderId}
                className="px-3 py-2 border border-gray-200 rounded-lg text-sm"
              />
              <select
                value={riderForm.vehicleType}
                onChange={(e) => setRiderForm({ ...riderForm, vehicleType: e.target.value })}
                className="px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white"
              >
                <option value="Bike">Bike</option>
                <option value="Scooter">Scooter</option>
                <option value="Cycle">Cycle</option>
                <option value="Van">Van</option>
              </select>
              <input
                placeholder="Vehicle Number (e.g. TN 72 AB 1234)"
                value={riderForm.vehicleNumber}
                onChange={(e) => setRiderForm({ ...riderForm, vehicleNumber: e.target.value })}
                className="px-3 py-2 border border-gray-200 rounded-lg text-sm"
              />
              <label className="flex items-center gap-2 px-3 py-2 border border-gray-200 rounded-lg text-xs font-medium">
                <input
                  type="checkbox"
                  checked={riderForm.isDemo}
                  onChange={(e) => setRiderForm({ ...riderForm, isDemo: e.target.checked })}
                />
                Tag as DEMO Rider
              </label>
              <div className="sm:col-span-3 flex gap-2 justify-end">
                <button type="button" onClick={() => setShowRiderForm(false)} className="px-4 py-2 bg-gray-100 rounded-lg text-xs font-semibold">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-xs font-semibold">
                  Save Partner
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {partners.map((p) => (
              <div key={p.id} className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-gray-900 text-sm flex items-center gap-1.5">
                      {p.name}
                      {p.isDemo && (
                        <span className="px-1.5 py-0.5 text-[10px] font-bold bg-amber-100 text-amber-800 rounded">DEMO</span>
                      )}
                    </div>
                    <div className="text-xs text-gray-500">{p.phone} • {p.vehicleType} {p.vehicleNumber}</div>
                  </div>
                  <span
                    className={`px-2 py-0.5 text-[10px] font-bold rounded-full ${
                      !p.isActive
                        ? 'bg-red-100 text-red-700'
                        : p.activeOrderId
                        ? 'bg-blue-100 text-blue-700'
                        : p.isAvailable
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-gray-100 text-gray-600'
                    }`}
                  >
                    {!p.isActive ? 'Deactivated' : p.activeOrderId ? `On Order #${p.activeOrderId}` : p.isAvailable ? 'Available' : 'Offline'}
                  </span>
                </div>
                <div className="text-[11px] text-gray-500 flex items-center justify-between gap-2">
                  <span>Deliveries: <strong>{p.totalDeliveries || 0}</strong></span>
                  {safeCoord(p.currentLat, -90, 90) !== null && safeCoord(p.currentLng, -180, 180) !== null ? (
                    <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      GPS: {Number(p.currentLat).toFixed(4)}, {Number(p.currentLng).toFixed(4)}
                      {p.lastLocationAt ? ` (${new Date(p.lastLocationAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })})` : ''}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                      Waiting for /delivery GPS
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-gray-100">
                  <button
                    onClick={() => handleToggleRiderActive(p)}
                    className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-semibold ${
                      p.isActive ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    {p.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                  <a
                    href={`https://wa.me/91${String(p.phone || '').replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(
                      `Hello ${p.name}! Open Rappani Delivery Portal to share live GPS:\n${typeof window !== 'undefined' ? window.location.origin : 'https://www.rappanistore.com'}/delivery\nLogin Mobile: ${p.phone}`
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    title="Send /delivery portal link via WhatsApp"
                    className="px-2.5 py-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <MessageCircle size={12} /> GPS Link
                  </a>
                  {safeCoord(p.currentLat, -90, 90) !== null && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('livemap')}
                      className="px-2.5 py-1.5 bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-lg text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <MapPin size={12} /> Map
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setEditingRiderId(p.id);
                      setRiderForm({
                        name: p.name,
                        phone: p.phone,
                        password: '',
                        vehicleType: p.vehicleType || 'Bike',
                        vehicleNumber: p.vehicleNumber || '',
                        shopIds: p.shopIds || [],
                        isActive: p.isActive,
                        isAvailable: p.isAvailable,
                        isDemo: Boolean(p.isDemo),
                      });
                      setShowRiderForm(true);
                    }}
                    className="px-3 py-1.5 bg-gray-100 rounded-lg text-xs font-semibold"
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => handleDeleteRider(p.id)}
                    className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
                    title="Delete Rider"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: EXTERNAL PROVIDERS & MASKED LOGS */}
      {activeTab === 'providers' && role === 'superadmin' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {providers.map((prov) => {
              const localCfg = settingsForm?.providers?.[prov.key] || { enabled: prov.enabled, environment: prov.environment };
              return (
                <div key={prov.key} className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-bold text-gray-900">{prov.displayName}</h3>
                      <p className="text-xs text-gray-500">
                        Server Credentials: {prov.configured ? 'Configured in ENV' : 'Not Configured in ENV'} • COD: {prov.supportsCod ? 'Enabled' : 'Prepaid Only'}
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={Boolean(localCfg.enabled)}
                      onChange={(e) => {
                        const updated = {
                          ...settingsForm,
                          providers: {
                            ...(settingsForm?.providers || {}),
                            [prov.key]: { ...localCfg, enabled: e.target.checked },
                          },
                        };
                        setSettingsForm(updated);
                        handleSaveSettings(undefined, updated);
                      }}
                    />
                  </div>
                  <div className="flex items-center gap-3">
                    <select
                      value={localCfg.environment || 'sandbox'}
                      onChange={(e) => {
                        setSettingsForm((prev: any) => ({
                          ...prev,
                          providers: {
                            ...(prev?.providers || {}),
                            [prov.key]: { ...localCfg, environment: e.target.value },
                          },
                        }));
                      }}
                      className="px-3 py-1.5 border border-gray-200 rounded-lg text-xs bg-white"
                    >
                      <option value="sandbox">Sandbox / UAT</option>
                      <option value="production">Production</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => handleTestProvider(prov.key, localCfg.environment || 'sandbox')}
                      className="px-3 py-1.5 bg-indigo-50 text-indigo-700 text-xs font-semibold rounded-lg hover:bg-indigo-100"
                    >
                      Test Connection
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSaveSettings()}
                      className="px-3 py-1.5 bg-gray-900 text-white text-xs font-semibold rounded-lg"
                    >
                      Save Toggle
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
            <div className="p-4 border-b border-gray-100 flex items-center justify-between">
              <h3 className="font-semibold text-gray-900">Masked External Delivery API Logs</h3>
              <button onClick={loadApiLogs} className="text-xs font-semibold text-indigo-600">Reload Logs</button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 text-gray-500 uppercase">
                  <tr>
                    <th className="px-4 py-3">Time</th>
                    <th className="px-4 py-3">Provider</th>
                    <th className="px-4 py-3">Endpoint</th>
                    <th className="px-4 py-3">HTTP</th>
                    <th className="px-4 py-3">Error / Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {apiLogs.length === 0 && (
                    <tr><td colSpan={5} className="px-4 py-6 text-center text-gray-400">No external API calls logged yet.</td></tr>
                  )}
                  {apiLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="px-4 py-2.5 text-gray-500 whitespace-nowrap">{new Date(log.createdAt).toLocaleString('en-IN')}</td>
                      <td className="px-4 py-2.5 font-bold uppercase">{log.provider} ({log.environment})</td>
                      <td className="px-4 py-2.5 font-mono text-[11px]">{log.endpoint}</td>
                      <td className="px-4 py-2.5">{log.httpStatus} {log.success ? 'OK' : 'FAIL'}</td>
                      <td className="px-4 py-2.5 text-red-600">{log.error || 'Success'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: RADIUS, PICKUP & PRIORITY SETTINGS */}
      {activeTab === 'settings' && (
        <form onSubmit={handleSaveSettings} className="space-y-6">
          <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm space-y-4">
            <h2 className="font-semibold text-gray-900">Hybrid Radius, Priority &amp; Demo Controls</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Delivery Radius (KM)</label>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="100"
                  value={settingsForm.radiusKm ?? 10}
                  onChange={(e) => setSettingsForm({ ...settingsForm, radiusKm: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Single Delivery Charge per Order (₹)</label>
                <input
                  type="number"
                  min="0"
                  value={settingsForm.defaultDeliveryCharge ?? 30}
                  onChange={(e) => setSettingsForm({ ...settingsForm, defaultDeliveryCharge: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Free Delivery Above Order (₹)</label>
                <input
                  type="number"
                  min="0"
                  placeholder="e.g. 200 or 300"
                  value={settingsForm.freeDeliveryAbove ?? 0}
                  onChange={(e) => setSettingsForm({ ...settingsForm, freeDeliveryAbove: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg"
                />
                <p className="text-[11px] text-gray-400 mt-1">0 = always charge; e.g. 200 = free on ₹200+</p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Booking Timeout (Seconds)</label>
                <input
                  type="number"
                  min="5"
                  max="300"
                  value={settingsForm.bookingTimeoutSeconds ?? 45}
                  onChange={(e) => setSettingsForm({ ...settingsForm, bookingTimeoutSeconds: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Dispatch Priority Mode</label>
                <select
                  value={settingsForm.priorityMode || 'external_first'}
                  onChange={(e) => setSettingsForm({ ...settingsForm, priorityMode: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg bg-white"
                >
                  <option value="external_first">External First (Fallback to Own Riders)</option>
                  <option value="own_first">Own Riders First (Fallback to External)</option>
                  <option value="manual">Manual Assignment Only</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs pt-4">
                <label className="flex items-center gap-2 p-2.5 bg-gray-50 rounded-lg">
                  <input
                    type="checkbox"
                    checked={settingsForm.ownDeliveryEnabled !== false}
                    onChange={(e) => setSettingsForm({ ...settingsForm, ownDeliveryEnabled: e.target.checked })}
                  />
                  Own Fleet Enabled
                </label>
                <label className="flex items-center gap-2 p-2.5 bg-gray-50 rounded-lg">
                  <input
                    type="checkbox"
                    checked={settingsForm.autoAssignEnabled !== false}
                    onChange={(e) => setSettingsForm({ ...settingsForm, autoAssignEnabled: e.target.checked })}
                  />
                  Auto Assign
                </label>
                <label className="flex items-center gap-2 p-2.5 bg-gray-50 rounded-lg">
                  <input
                    type="checkbox"
                    checked={settingsForm.fallbackToOwnOnExternalFail !== false}
                    onChange={(e) => setSettingsForm({ ...settingsForm, fallbackToOwnOnExternalFail: e.target.checked })}
                  />
                  Fallback on Ext Fail
                </label>
                <label className="flex items-center gap-2 p-2.5 bg-amber-50 border border-amber-200 rounded-lg font-semibold text-amber-900">
                  <input
                    type="checkbox"
                    checked={Boolean(settingsForm.demoModeEnabled)}
                    onChange={(e) => setSettingsForm({ ...settingsForm, demoModeEnabled: e.target.checked })}
                  />
                  DEMO Mode (Simulated)
                </label>
              </div>
            </div>
          </div>

          <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold text-gray-900">Shop Pickup Coordinates (Click Map to Pin Exact Shop Location)</h2>
                <p className="text-xs text-gray-500">Radius calculations strictly use Admin-configured shop coordinates — never guessed coordinates.</p>
              </div>
              {shops.length > 0 && (
                <select
                  value={selectedPickupShopId}
                  onChange={(e) => handleShopPickupChange(e.target.value)}
                  className="px-3 py-1.5 border border-gray-200 rounded-lg text-xs font-semibold bg-white"
                >
                  {shops.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <input
                type="number"
                step="any"
                placeholder="Pickup Latitude (e.g. 8.7012)"
                value={settingsForm.pickupLat ?? ''}
                onChange={(e) => setSettingsForm({ ...settingsForm, pickupLat: e.target.value })}
                className="px-3 py-2 border border-gray-200 rounded-lg"
              />
              <input
                type="number"
                step="any"
                placeholder="Pickup Longitude (e.g. 77.7110)"
                value={settingsForm.pickupLng ?? ''}
                onChange={(e) => setSettingsForm({ ...settingsForm, pickupLng: e.target.value })}
                className="px-3 py-2 border border-gray-200 rounded-lg"
              />
              <input
                placeholder="Pickup Address"
                value={settingsForm.pickupAddress ?? ''}
                onChange={(e) => setSettingsForm({ ...settingsForm, pickupAddress: e.target.value })}
                className="px-3 py-2 border border-gray-200 rounded-lg"
              />
            </div>

            <div className="h-64 w-full rounded-xl overflow-hidden border border-gray-200">
              <SafeMapWrapper>
                <MapContainer center={activeMapCenter} zoom={13} className="h-full w-full">
                  <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                  <PickupCoordinatePicker
                    onPick={(lat, lng) => setSettingsForm({ ...settingsForm, pickupLat: lat, pickupLng: lng })}
                  />
                  {formPickupLat !== null && formPickupLng !== null && (
                    <Marker position={[formPickupLat, formPickupLng]} icon={shopIcon} />
                  )}
                </MapContainer>
              </SafeMapWrapper>
            </div>

            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-indigo-600 text-white text-sm font-semibold rounded-xl hover:bg-indigo-700"
            >
              <Save size={16} /> {savingSettings ? 'Saving...' : 'Save Delivery Settings'}
            </button>
          </div>
        </form>
      )}

      {/* TAB 5: LIVE FLEET MAP */}
      {activeTab === 'livemap' && (
        <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold text-gray-900">Live Delivery Fleet &amp; Active Orders Map</h2>
              <p className="text-xs text-gray-500">Blue: Shop Pickups • Green: Live Riders • Red: Customer Drops</p>
            </div>
            {dashboard?.settings?.demoModeEnabled &&
              tasks
                .filter((t) => !['Delivered', 'Cancelled'].includes(t.status))
                .slice(0, 1)
                .map((t) => (
                  <button
                    key={t.id}
                    onClick={() => handleDemoGpsStep(t.orderId)}
                    className="px-3 py-1.5 bg-amber-100 text-amber-900 text-xs font-bold rounded-lg border border-amber-300"
                  >
                    Simulate DEMO GPS Step (#{t.orderId})
                  </button>
                ))}
          </div>

          <div className="h-[460px] w-full rounded-xl overflow-hidden border border-gray-200">
            <SafeMapWrapper>
              <MapContainer center={activeMapCenter} zoom={13} className="h-full w-full">
                <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />

                {shops
                  .filter((s) => safeCoord(s.latitude, -90, 90) !== null && safeCoord(s.longitude, -180, 180) !== null)
                  .map((s) => (
                    <Marker key={s.id} position={[Number(s.latitude), Number(s.longitude)]} icon={shopIcon}>
                      <Popup>
                        <strong>🏪 {s.name}</strong>
                        <br />
                        Pickup Point
                      </Popup>
                    </Marker>
                  ))}

                {partners
                  .filter((p) => p.isActive && safeCoord(p.currentLat, -90, 90) !== null && safeCoord(p.currentLng, -180, 180) !== null)
                  .map((p) => (
                    <Marker key={p.id} position={[Number(p.currentLat), Number(p.currentLng)]} icon={riderIcon}>
                      <Popup>
                        <strong>🛵 {p.name}{p.isDemo ? ' [DEMO]' : ''}</strong>
                        <br />
                        {p.activeOrderId ? `Delivering #${p.activeOrderId}` : p.isAvailable ? 'Available' : 'Offline'}
                      </Popup>
                    </Marker>
                  ))}

                {tasks
                  .filter((t) => !['Delivered', 'Cancelled'].includes(t.status) && safeCoord(t.drop?.lat, -90, 90) !== null && safeCoord(t.drop?.lng, -180, 180) !== null)
                  .map((t) => {
                    const pLat = safeCoord(t.pickup?.lat, -90, 90);
                    const pLng = safeCoord(t.pickup?.lng, -180, 180);
                    const lLat = safeCoord(t.liveLocation?.lat, -90, 90);
                    const lLng = safeCoord(t.liveLocation?.lng, -180, 180);
                    return (
                      <React.Fragment key={t.id}>
                        <Marker position={[Number(t.drop.lat), Number(t.drop.lng)]} icon={dropIcon}>
                          <Popup>
                            <strong>📦 Order #{t.orderId}</strong> ({t.status})
                            <br />
                            {t.drop.customerName} — {t.distanceKm} KM
                          </Popup>
                        </Marker>
                        {pLat !== null && pLng !== null && (
                          <Polyline
                            positions={[
                              [pLat, pLng],
                              ...(lLat !== null && lLng !== null ? [[lLat, lLng] as [number, number]] : []),
                              [Number(t.drop.lat), Number(t.drop.lng)],
                            ]}
                            pathOptions={{ color: '#4f46e5', weight: 3, dashArray: '6 6' }}
                          />
                        )}
                      </React.Fragment>
                    );
                  })}
              </MapContainer>
            </SafeMapWrapper>
          </div>
        </div>
      )}
    </div>
  );
}
