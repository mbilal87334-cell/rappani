import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Bot,
  CheckCircle,
  FileText,
  Inbox,
  Link2,
  MessageSquare,
  Phone,
  Plus,
  PowerOff,
  QrCode,
  RefreshCw,
  RotateCcw,
  Send,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Tag,
  Trash2,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { API_BASE } from '../../App';

type TabKey =
  | 'overview'
  | 'conversations'
  | 'requests'
  | 'connection'
  | 'settings'
  | 'templates'
  | 'logs';

export default function WhatsAppManager() {
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [loading, setLoading] = useState(true);
  const [dashboard, setDashboard] = useState<any>(null);
  const [role, setRole] = useState<'superadmin' | 'shopadmin'>('superadmin');

  // Baileys persistent session state (preserved)
  const [isConnected, setIsConnected] = useState(false);
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [status, setStatus] = useState<string>('initializing');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [connectedPhone, setConnectedPhone] = useState<string | null>(null);
  const [connectedName, setConnectedName] = useState<string | null>(null);
  const [isResetting, setIsResetting] = useState(false);
  const [isDisconnecting, setIsDisconnecting] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [pairPhone, setPairPhone] = useState('');
  const [pairingCode, setPairingCode] = useState<string | null>(null);
  const [isRequestingCode, setIsRequestingCode] = useState(false);

  // Meta Cloud API live verify & test message
  const [cloudVerifyResult, setCloudVerifyResult] = useState<any>(null);
  const [verifyingCloud, setVerifyingCloud] = useState(false);
  const [testPhone, setTestPhone] = useState('');
  const [testMessage, setTestMessage] = useState('Hello from Rappani Store WhatsApp AI System!');
  const [sendingTest, setSendingTest] = useState(false);

  // Conversations & Human Support Inbox
  const [conversations, setConversations] = useState<any[]>([]);
  const [selectedPhone, setSelectedPhone] = useState<string | null>(null);
  const [threadMessages, setThreadMessages] = useState<any[]>([]);
  const [selectedConvDoc, setSelectedConvDoc] = useState<any>(null);
  const [replyText, setReplyText] = useState('');
  const [handoffOnly, setHandoffOnly] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);

  // Cancellation / Return / Refund Requests
  const [requests, setRequests] = useState<any[]>([]);
  const [requestFilter, setRequestFilter] = useState('All');
  const [adminNotesMap, setAdminNotesMap] = useState<Record<string, string>>({});

  // Templates & Coupon Broadcast
  const [templates, setTemplates] = useState<any[]>([]);
  const [coupons, setCoupons] = useState<any[]>([]);
  const [newTpl, setNewTpl] = useState({
    name: '',
    displayName: '',
    category: 'UTILITY',
    language: 'en',
    header: '',
    body: '',
    footer: 'Rappani Store • Tirunelveli',
  });
  const [showNewTplForm, setShowNewTplForm] = useState(false);

  // Bot & Shop Settings
  const [globalSettings, setGlobalSettings] = useState<any>(null);
  const [shopConfigs, setShopConfigs] = useState<any[]>([]);
  const [shopsList, setShopsList] = useState<any[]>([]);
  const [shopAdminConfig, setShopAdminConfig] = useState<any>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  // Message Logs
  const [logs, setLogs] = useState<any[]>([]);
  const [logStatusFilter, setLogStatusFilter] = useState('all');
  const [logPhoneFilter, setLogPhoneFilter] = useState('');

  const getToken = () => localStorage.getItem('adminToken') || '';

  const apiJson = async (url: string, options: RequestInit = {}) => {
    const res = await fetch(`${API_BASE}${url}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getToken()}`,
        ...(options.headers || {}),
      },
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  };

  const fetchDashboard = async () => {
    const { ok, data } = await apiJson('/admin/whatsapp/dashboard');
    if (ok && data?.success) {
      setDashboard(data);
      setRole(data.role || 'superadmin');
      if (data.baileys) {
        setIsConnected(Boolean(data.baileys.connected));
        setQrCode(data.baileys.qr || null);
        setStatus(data.baileys.status || 'initializing');
        setErrorMsg(data.baileys.error || null);
        setConnectedPhone(data.baileys.phone || null);
        setConnectedName(data.baileys.name || null);
      }
    }
    setLoading(false);
  };

  const fetchBaileysStatus = async () => {
    const { ok, status: code, data } = await apiJson('/admin/whatsapp/status');
    if (ok) {
      setIsConnected(Boolean(data.connected));
      setQrCode(data.qr || null);
      setStatus(data.status || 'initializing');
      setErrorMsg(data.error || null);
      setConnectedPhone(data.phone || null);
      setConnectedName(data.name || null);
      if (data.connected) setPairingCode(null);
    } else if (code !== 403) {
      setErrorMsg(data.error || 'Status check failed');
    }
  };

  const fetchConversations = async () => {
    const { ok, data } = await apiJson(
      `/admin/whatsapp/conversations${handoffOnly ? '?handoff=true' : ''}`
    );
    if (ok && data?.conversations) {
      setConversations(data.conversations);
    }
  };

  const openThread = async (phone: string) => {
    setSelectedPhone(phone);
    const { ok, data } = await apiJson(`/admin/whatsapp/conversations/${phone}/messages`);
    if (ok) {
      setThreadMessages(data.messages || []);
      setSelectedConvDoc(data.conversation || null);
      fetchConversations();
    }
  };

  const fetchRequests = async () => {
    const q = requestFilter !== 'All' ? `?status=${encodeURIComponent(requestFilter)}` : '';
    const { ok, data } = await apiJson(`/admin/whatsapp/requests${q}`);
    if (ok && data?.requests) setRequests(data.requests);
  };

  const fetchTemplatesAndCoupons = async () => {
    const [tplRes, cpnRes] = await Promise.all([
      apiJson('/admin/whatsapp/templates'),
      apiJson('/coupons'),
    ]);
    if (tplRes.ok && tplRes.data?.templates) setTemplates(tplRes.data.templates);
    if (cpnRes.ok && Array.isArray(cpnRes.data)) setCoupons(cpnRes.data);
  };

  const fetchSettings = async () => {
    const { ok, data } = await apiJson('/admin/whatsapp/settings');
    if (ok) {
      if (data.role === 'shopadmin') {
        setShopAdminConfig(data.shopConfig || {});
      } else {
        setGlobalSettings(data.globalConfig || {});
        setShopConfigs(data.shopConfigs || []);
        setShopsList(data.shops || []);
      }
    }
  };

  const fetchLogs = async () => {
    const params = new URLSearchParams();
    if (logStatusFilter !== 'all') params.set('status', logStatusFilter);
    if (logPhoneFilter.trim()) params.set('phone', logPhoneFilter.trim());
    const { ok, data } = await apiJson(`/admin/whatsapp/logs?${params.toString()}`);
    if (ok && data?.logs) setLogs(data.logs);
  };

  useEffect(() => {
    fetchDashboard();
    const timer = setInterval(() => {
      fetchDashboard();
      if (activeTab === 'connection' && role === 'superadmin') fetchBaileysStatus();
      if (activeTab === 'conversations') fetchConversations();
    }, 6000);
    return () => clearInterval(timer);
  }, [activeTab, role, handoffOnly]);

  useEffect(() => {
    if (activeTab === 'conversations') fetchConversations();
    if (activeTab === 'requests') fetchRequests();
    if (activeTab === 'templates') fetchTemplatesAndCoupons();
    if (activeTab === 'settings') fetchSettings();
    if (activeTab === 'logs') fetchLogs();
  }, [activeTab, requestFilter, handoffOnly, logStatusFilter]);

  const handleVerifyCloud = async () => {
    setVerifyingCloud(true);
    const { data } = await apiJson('/admin/whatsapp/cloud/verify', { method: 'POST' });
    setCloudVerifyResult(data);
    setVerifyingCloud(false);
    if (data.connected) toast.success('Meta WhatsApp Business Cloud API verified live!');
    else toast.error(data.error || 'Meta Cloud API not connected');
  };

  const handleSendTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testPhone.trim()) return;
    setSendingTest(true);
    const { data } = await apiJson('/admin/whatsapp/cloud/test-message', {
      method: 'POST',
      body: JSON.stringify({ phone: testPhone.trim(), message: testMessage }),
    });
    setSendingTest(false);
    if (data.success) {
      toast.success(`Test message delivered via ${data.channel || 'WhatsApp'}`);
      fetchDashboard();
    } else {
      toast.error(data.error || 'Failed to send test message');
    }
  };

  const handleResetQr = async () => {
    setIsResetting(true);
    setPairingCode(null);
    const { ok, data } = await apiJson('/admin/whatsapp/reset', { method: 'POST' });
    if (ok) {
      setQrCode(data.qr || null);
      toast.success('Requested fresh Baileys QR session');
    } else {
      toast.error(data.error || 'Failed to reset session');
    }
    setIsResetting(false);
    fetchDashboard();
  };

  const handleDisconnectBaileys = async () => {
    if (!confirmDisconnect) {
      setConfirmDisconnect(true);
      return;
    }
    setIsDisconnecting(true);
    setConfirmDisconnect(false);
    const { ok, data } = await apiJson('/admin/whatsapp/disconnect', { method: 'POST' });
    setIsDisconnecting(false);
    if (ok) {
      setIsConnected(false);
      setQrCode(null);
      setConnectedPhone(null);
      toast.success('WhatsApp session disconnected');
    } else {
      toast.error(data.error || 'Failed to disconnect');
    }
    fetchDashboard();
  };

  const handleRequestPairingCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pairPhone.trim()) return;
    setIsRequestingCode(true);
    const { ok, data } = await apiJson('/admin/whatsapp/pairing-code', {
      method: 'POST',
      body: JSON.stringify({ phone: pairPhone.trim() }),
    });
    setIsRequestingCode(false);
    if (ok && data.code) {
      setPairingCode(data.code);
      toast.success('8-digit pairing code generated');
    } else {
      toast.error(data.error || 'Failed to generate pairing code');
    }
  };

  const handleSendHumanReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPhone || !replyText.trim()) return;
    setSendingReply(true);
    const { data } = await apiJson(`/admin/whatsapp/conversations/${selectedPhone}/reply`, {
      method: 'POST',
      body: JSON.stringify({ message: replyText.trim() }),
    });
    setSendingReply(false);
    if (data.success) {
      setReplyText('');
      toast.success('Reply sent & human mode enabled');
      openThread(selectedPhone);
    } else {
      toast.error(data.error || 'Failed to send reply');
    }
  };

  const handleReleaseToBot = async (phone: string) => {
    const { ok } = await apiJson(`/admin/whatsapp/conversations/${phone}/release`, {
      method: 'POST',
    });
    if (ok) {
      toast.success('Conversation returned to automated AI bot');
      openThread(phone);
    }
  };

  const handleRequestDecision = async (reqId: string, action: 'approve' | 'reject' | 'refund') => {
    const { ok, data } = await apiJson(`/admin/whatsapp/requests/${reqId}/decision`, {
      method: 'POST',
      body: JSON.stringify({ action, adminNotes: adminNotesMap[reqId] || '' }),
    });
    if (ok) {
      toast.success(`Request ${reqId} marked ${action}`);
      fetchRequests();
      fetchDashboard();
    } else {
      toast.error(data.error || 'Action failed');
    }
  };

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    const { ok, data } = await apiJson('/admin/whatsapp/templates', {
      method: 'POST',
      body: JSON.stringify(newTpl),
    });
    if (ok) {
      toast.success('Template saved');
      setShowNewTplForm(false);
      setNewTpl({
        name: '',
        displayName: '',
        category: 'UTILITY',
        language: 'en',
        header: '',
        body: '',
        footer: 'Rappani Store • Tirunelveli',
      });
      fetchTemplatesAndCoupons();
    } else {
      toast.error(data.error || 'Failed to save template');
    }
  };

  const handleSaveSettings = async (payload: any) => {
    setSavingSettings(true);
    const { ok, data } = await apiJson('/admin/whatsapp/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    setSavingSettings(false);
    if (ok) {
      toast.success('WhatsApp settings saved');
      fetchSettings();
      fetchDashboard();
    } else {
      toast.error(data.error || 'Save failed');
    }
  };

  const handleRetryLog = async (id: string) => {
    const { ok, data } = await apiJson(`/admin/whatsapp/logs/${id}/retry`, { method: 'POST' });
    if (ok && data.success) {
      toast.success('Retry succeeded!');
    } else {
      toast.error(data.error || 'Retry failed');
    }
    fetchLogs();
    fetchDashboard();
  };

  const handleBroadcastCoupon = async (couponId: string, code: string) => {
    const { ok, data } = await apiJson('/admin/whatsapp/offers/broadcast', {
      method: 'POST',
      body: JSON.stringify({ couponId }),
    });
    if (ok) {
      toast.success(`Sent ${code} offer to ${data.sent} opted-in customer(s) (${data.failed} failed)`);
    } else {
      toast.error(data.error || 'Broadcast failed');
    }
  };

  const tabs: Array<{ key: TabKey; label: string; icon: any; badge?: number }> = useMemo(
    () => [
      { key: 'overview', label: 'Overview', icon: Activity },
      {
        key: 'conversations',
        label: 'Inbox & Support',
        icon: Inbox,
        badge: dashboard?.metrics?.activeHandoffs || 0,
      },
      {
        key: 'requests',
        label: 'Cancel / Returns',
        icon: ShoppingBag,
        badge: dashboard?.metrics?.pendingRequests || 0,
      },
      { key: 'connection', label: 'Cloud API & Device', icon: Link2 },
      { key: 'settings', label: 'Bot & Shop Alerts', icon: Settings },
      ...(role === 'superadmin' ? [{ key: 'templates' as TabKey, label: 'Templates & Offers', icon: Tag }] : []),
      {
        key: 'logs',
        label: 'Logs & Retries',
        icon: FileText,
        badge: dashboard?.metrics?.failedMessages || 0,
      },
    ],
    [dashboard, role]
  );

  const metrics = dashboard?.metrics || {};
  const cloud = dashboard?.cloudApi || {};

  return (
    <div className="max-w-6xl mx-auto pb-12 space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 tracking-tight flex items-center gap-2.5">
            <Bot className="w-7 h-7 text-emerald-600" />
            WhatsApp AI & Order Command Center
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            {role === 'shopadmin'
              ? `Shop-scoped WhatsApp inbox, requests, delivery notifications, and shop alert number.`
              : `Meta Business Cloud API + Persistent Baileys Bot, Tamil/English Ordering, Order Tracking, Returns & Gemini AI.`}
          </p>
        </div>

        <button
          onClick={fetchDashboard}
          className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-gray-200 rounded-xl text-sm font-medium text-gray-700 hover:bg-gray-50 shadow-sm w-max"
        >
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          Refresh Status
        </button>
      </div>

      {/* Responsive Pill Tab Bar */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-all ${
                active
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-50'
              }`}
            >
              <Icon size={15} />
              <span>{tab.label}</span>
              {Boolean(tab.badge && tab.badge > 0) && (
                <span
                  className={`px-1.5 py-0.5 text-[10px] rounded-full font-bold ${
                    active ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW & ANALYTICS */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* KPI Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
              <div className="text-xs font-medium text-gray-500">WhatsApp Orders</div>
              <div className="text-2xl font-bold text-gray-900 mt-1">
                {metrics.whatsappOrdersCount ?? 0}
              </div>
              <div className="text-xs text-emerald-600 font-semibold mt-1">
                Revenue: ₹{(metrics.whatsappOrdersRevenue ?? 0).toLocaleString()}
              </div>
            </div>
            <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
              <div className="text-xs font-medium text-gray-500">Customer Conversations</div>
              <div className="text-2xl font-bold text-gray-900 mt-1">
                {metrics.totalConversations ?? 0}
              </div>
              <div className="text-xs text-amber-600 font-semibold mt-1">
                {metrics.activeHandoffs ?? 0} Active Human Handoffs
              </div>
            </div>
            <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
              <div className="text-xs font-medium text-gray-500">Messages Processed</div>
              <div className="text-2xl font-bold text-gray-900 mt-1">
                {metrics.totalMessages ?? 0}
              </div>
              <div className="text-xs text-gray-500 mt-1">
                {metrics.inboundMessages ?? 0} In / {metrics.outboundMessages ?? 0} Out
              </div>
            </div>
            <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
              <div className="text-xs font-medium text-gray-500">Requests & Failures</div>
              <div className="text-2xl font-bold text-gray-900 mt-1">
                {metrics.pendingRequests ?? 0} Pending
              </div>
              <div
                className={`text-xs font-semibold mt-1 ${
                  (metrics.failedMessages ?? 0) > 0 ? 'text-red-600' : 'text-emerald-600'
                }`}
              >
                {metrics.failedMessages ?? 0} Failed Deliveries
              </div>
            </div>
          </div>

          {/* Connection Summary + 7-day Analytics */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
              <h2 className="font-semibold text-gray-900 flex items-center gap-2">
                <ShieldCheck size={18} className="text-emerald-600" />
                Active Channels
              </h2>
              <div className="p-3.5 rounded-lg border border-gray-100 bg-gray-50 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-gray-700">Meta Business Cloud API</span>
                  {cloud.configured ? (
                    <span className="px-2 py-0.5 text-[11px] font-bold bg-emerald-100 text-emerald-800 rounded-full">
                      Env Configured
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 text-[11px] font-bold bg-amber-100 text-amber-800 rounded-full">
                      Keys Missing
                    </span>
                  )}
                </div>
                <p className="text-xs text-gray-500">
                  {cloud.configured
                    ? `Phone ID: ${cloud.phoneNumberId}`
                    : 'Set WHATSAPP_ACCESS_TOKEN & WHATSAPP_PHONE_NUMBER_ID in Render env.'}
                </p>
              </div>

              <div className="p-3.5 rounded-lg border border-gray-100 bg-gray-50 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-gray-700">Baileys Bot Session</span>
                  {isConnected ? (
                    <span className="px-2 py-0.5 text-[11px] font-bold bg-emerald-100 text-emerald-800 rounded-full">
                      Connected
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 text-[11px] font-bold bg-gray-200 text-gray-700 rounded-full">
                      {status}
                    </span>
                  )}
                </div>
                <p className="text-xs text-gray-500">
                  {connectedPhone ? `+${connectedPhone}` : 'No linked fallback phone session'}
                </p>
              </div>

              <button
                onClick={() => setActiveTab('connection')}
                className="w-full py-2 px-3 bg-gray-900 text-white text-xs font-semibold rounded-lg hover:bg-gray-800"
              >
                Manage Cloud API & Webhook
              </button>
            </div>

            <div className="lg:col-span-2 bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h2 className="font-semibold text-gray-900 mb-4">7-Day WhatsApp Activity</h2>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dashboard?.analyticsSeries || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="messages" name="Messages" fill="#10b981" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="orders" name="Orders" fill="#6366f1" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CONVERSATIONS & HUMAN AGENT HANDOFF */}
      {activeTab === 'conversations' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden flex flex-col max-h-[600px]">
            <div className="p-3.5 border-b border-gray-100 flex items-center justify-between">
              <span className="font-semibold text-sm text-gray-900">Customer Chats</span>
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={handoffOnly}
                  onChange={(e) => setHandoffOnly(e.target.checked)}
                  className="rounded text-emerald-600"
                />
                Human Handoff Only
              </label>
            </div>
            <div className="divide-y divide-gray-100 overflow-y-auto flex-1">
              {conversations.length === 0 && (
                <div className="p-6 text-center text-xs text-gray-500">
                  No WhatsApp customer conversations yet.
                </div>
              )}
              {conversations.map((c) => (
                <button
                  key={c.phone}
                  onClick={() => openThread(c.phone)}
                  className={`w-full text-left p-3.5 hover:bg-gray-50 transition-colors ${
                    selectedPhone === c.phone ? 'bg-emerald-50/70' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-gray-900 truncate">
                      {c.customerName || `+${c.phone}`}
                    </span>
                    <div className="flex items-center gap-1">
                      <span className="px-1.5 py-0.5 text-[10px] font-bold bg-gray-100 text-gray-700 rounded">
                        {(c.language || 'en').toUpperCase()}
                      </span>
                      {c.humanTakeover && (
                        <span className="px-1.5 py-0.5 text-[10px] font-bold bg-amber-100 text-amber-800 rounded">
                          HUMAN
                        </span>
                      )}
                      {c.unreadCount > 0 && (
                        <span className="px-1.5 py-0.5 text-[10px] font-bold bg-emerald-600 text-white rounded-full">
                          {c.unreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="text-xs text-gray-500 mt-0.5">+{c.phone} • {c.state}</div>
                  <div className="text-xs text-gray-600 truncate mt-1">{c.lastMessageText || '...'}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-8 bg-white border border-gray-200 rounded-xl shadow-sm flex flex-col h-[600px]">
            {!selectedPhone ? (
              <div className="flex-1 flex flex-col items-center justify-center text-gray-400 p-8 text-center">
                <MessageSquare size={40} className="mb-3 opacity-40" />
                <p className="text-sm font-medium text-gray-600">Select a conversation to inspect messages & reply live</p>
              </div>
            ) : (
              <>
                <div className="p-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-bold text-gray-900 text-sm">
                      {selectedConvDoc?.customerName || `+${selectedPhone}`} (+{selectedPhone})
                    </div>
                    <div className="text-xs text-gray-500">
                      State: {selectedConvDoc?.state} • Cart: {selectedConvDoc?.cart?.length || 0} item(s) • Consent:{' '}
                      {selectedConvDoc?.consentOptIn !== false ? 'Opted-In' : 'Opted-Out'}
                    </div>
                  </div>
                  {selectedConvDoc?.humanTakeover ? (
                    <button
                      onClick={() => handleReleaseToBot(selectedPhone)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 text-white text-xs font-semibold rounded-lg hover:bg-emerald-700"
                    >
                      <Bot size={14} /> Resume AI Bot
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-50 text-blue-700 text-xs font-semibold rounded-full">
                      <Sparkles size={12} /> AI Bot Active
                    </span>
                  )}
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-gray-50">
                  {threadMessages.map((msg) => (
                    <div
                      key={msg._id}
                      className={`flex ${msg.direction === 'out' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm whitespace-pre-wrap shadow-sm ${
                          msg.direction === 'out'
                            ? 'bg-emerald-600 text-white rounded-br-none'
                            : 'bg-white text-gray-800 border border-gray-200 rounded-bl-none'
                        }`}
                      >
                        <div>{msg.body}</div>
                        <div
                          className={`text-[10px] mt-1 flex items-center justify-end gap-1.5 ${
                            msg.direction === 'out' ? 'text-emerald-100' : 'text-gray-400'
                          }`}
                        >
                          <span>{new Date(msg.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span>
                          {msg.direction === 'out' && <span>• {msg.status}</span>}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <form onSubmit={handleSendHumanReply} className="p-3.5 border-t border-gray-100 flex gap-2">
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Type human support reply (pauses AI bot automatically)..."
                    className="flex-1 px-3.5 py-2 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <button
                    type="submit"
                    disabled={sendingReply || !replyText.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-gray-900 text-white text-sm font-semibold rounded-xl hover:bg-gray-800 disabled:opacity-50"
                  >
                    <Send size={15} /> Send
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: CANCELLATION, RETURN & REFUND WORKFLOW */}
      {activeTab === 'requests' && (
        <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
          <div className="p-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold text-gray-900">Order Cancellation, Return & Refund Requests</h2>
            <select
              value={requestFilter}
              onChange={(e) => setRequestFilter(e.target.value)}
              className="px-3 py-1.5 border border-gray-200 rounded-lg text-sm bg-white"
            >
              <option value="All">All Requests</option>
              <option value="Pending">Pending</option>
              <option value="Approved">Approved</option>
              <option value="Refunded">Refunded</option>
              <option value="Rejected">Rejected</option>
            </select>
          </div>
          <div className="divide-y divide-gray-100">
            {requests.length === 0 && (
              <div className="p-8 text-center text-sm text-gray-500">No requests found.</div>
            )}
            {requests.map((r) => (
              <div key={r.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-gray-900 text-sm">{r.id}</span>
                    <span className="px-2 py-0.5 text-xs font-bold uppercase rounded bg-indigo-50 text-indigo-700">
                      {r.type}
                    </span>
                    <span className="text-xs font-semibold text-gray-700">Order: #{r.orderId}</span>
                    <span
                      className={`px-2 py-0.5 text-xs font-bold rounded-full ${
                        r.status === 'Pending'
                          ? 'bg-amber-100 text-amber-800'
                          : r.status === 'Approved' || r.status === 'Refunded'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-red-100 text-red-700'
                      }`}
                    >
                      {r.status}
                    </span>
                  </div>
                  <div className="text-xs text-gray-600">
                    Customer: <strong>{r.customerName}</strong> ({r.customerPhone}) • Payment: {r.paymentMethod} ({r.paymentStatus})
                    {r.paymentVerified ? (
                      <span className="ml-2 text-emerald-700 font-semibold">• Verified Paid (₹{r.refundAmount})</span>
                    ) : (
                      <span className="ml-2 text-gray-500">• Online Refund Not Applicable / Unverified</span>
                    )}
                  </div>
                  <div className="text-xs text-gray-700 bg-gray-50 px-2.5 py-1.5 rounded-lg inline-block">
                    Reason: {r.reason}
                  </div>
                </div>

                {r.status === 'Pending' && (
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <input
                      type="text"
                      placeholder="Optional admin note..."
                      value={adminNotesMap[r.id] || ''}
                      onChange={(e) => setAdminNotesMap({ ...adminNotesMap, [r.id]: e.target.value })}
                      className="px-2.5 py-1.5 text-xs border border-gray-200 rounded-lg"
                    />
                    <button
                      onClick={() => handleRequestDecision(r.id, 'approve')}
                      className="px-3 py-1.5 bg-emerald-600 text-white text-xs font-semibold rounded-lg hover:bg-emerald-700"
                    >
                      Approve
                    </button>
                    {r.paymentVerified && (
                      <button
                        onClick={() => handleRequestDecision(r.id, 'refund')}
                        className="px-3 py-1.5 bg-indigo-600 text-white text-xs font-semibold rounded-lg hover:bg-indigo-700"
                      >
                        Approve & Refund
                      </button>
                    )}
                    <button
                      onClick={() => handleRequestDecision(r.id, 'reject')}
                      className="px-3 py-1.5 bg-red-50 text-red-700 text-xs font-semibold rounded-lg hover:bg-red-100"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: META CLOUD API + PRESERVED BAILEYS DEVICE LINK */}
      {activeTab === 'connection' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Meta Cloud API Configuration Status */}
            <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-gray-900 flex items-center gap-2">
                  <ShieldCheck className="text-emerald-600" size={20} />
                  Meta WhatsApp Business Cloud API
                </h2>
                {role === 'superadmin' && (
                  <button
                    onClick={handleVerifyCloud}
                    disabled={verifyingCloud}
                    className="px-3 py-1.5 bg-emerald-600 text-white text-xs font-semibold rounded-lg hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {verifyingCloud ? 'Checking...' : 'Test Live Meta API'}
                  </button>
                )}
              </div>

              <div className="text-xs space-y-2 bg-gray-50 p-4 rounded-xl border border-gray-100">
                <div className="flex justify-between">
                  <span className="text-gray-500">Access Token (`WHATSAPP_ACCESS_TOKEN`):</span>
                  <span className="font-mono font-semibold text-gray-800">
                    {cloud.hasAccessToken ? cloud.accessTokenMasked : 'Not Set'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Phone Number ID (`WHATSAPP_PHONE_NUMBER_ID`):</span>
                  <span className="font-mono font-semibold text-gray-800">
                    {cloud.phoneNumberId || 'Not Set'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">WABA ID (`WHATSAPP_BUSINESS_ACCOUNT_ID`):</span>
                  <span className="font-mono font-semibold text-gray-800">
                    {cloud.wabaId || 'Not Set'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Webhook Verify Token:</span>
                  <span className="font-mono font-semibold text-gray-800">
                    {cloud.verifyTokenConfigured ? cloud.verifyTokenMasked : 'Not Set'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Webhook HMAC App Secret:</span>
                  <span className="font-semibold text-gray-800">
                    {cloud.appSecretConfigured ? 'Enforced' : 'Not Set (Optional)'}
                  </span>
                </div>
                <div className="pt-2 border-t border-gray-200">
                  <span className="text-gray-500 block">Webhook Callback URL:</span>
                  <code className="text-[11px] text-indigo-700 break-all">{cloud.webhookUrl}</code>
                </div>
              </div>

              {cloudVerifyResult && (
                <div
                  className={`p-3.5 rounded-xl text-xs border ${
                    cloudVerifyResult.connected
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-red-50 border-red-200 text-red-800'
                  }`}
                >
                  {cloudVerifyResult.connected ? (
                    <div>
                      <strong>Live Meta API Connected!</strong>
                      <div>Verified Name: {cloudVerifyResult.verifiedName || 'N/A'}</div>
                      <div>Number: {cloudVerifyResult.displayPhoneNumber || 'N/A'} • Quality: {cloudVerifyResult.qualityRating || 'N/A'}</div>
                    </div>
                  ) : (
                    <div>
                      <strong>Not Connected:</strong> {cloudVerifyResult.error}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Test Message Sender */}
            <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm space-y-4">
              <h2 className="font-semibold text-gray-900 flex items-center gap-2">
                <Send size={18} className="text-indigo-600" />
                Send Test WhatsApp Message
              </h2>
              <p className="text-xs text-gray-500">
                Uses Meta Cloud API first when configured, or falls back seamlessly to the linked Baileys device.
              </p>
              <form onSubmit={handleSendTest} className="space-y-3">
                <input
                  type="text"
                  placeholder="Customer Mobile (e.g. 9876543210)"
                  value={testPhone}
                  onChange={(e) => setTestPhone(e.target.value)}
                  className="w-full px-3.5 py-2 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <textarea
                  rows={3}
                  value={testMessage}
                  onChange={(e) => setTestMessage(e.target.value)}
                  className="w-full px-3.5 py-2 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <button
                  type="submit"
                  disabled={sendingTest || !testPhone.trim()}
                  className="w-full py-2.5 px-4 bg-gray-900 text-white text-sm font-semibold rounded-xl hover:bg-gray-800 disabled:opacity-50"
                >
                  {sendingTest ? 'Sending...' : 'Send Test Message'}
                </button>
              </form>
            </div>
          </div>

          {/* Preserved Baileys Persistent Link Section (Super Admin) */}
          {role === 'superadmin' && (
            <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
              <div className="p-6 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  {isConnected ? (
                    <div className="p-2.5 bg-green-50 text-green-600 rounded-xl">
                      <CheckCircle size={24} />
                    </div>
                  ) : (
                    <div className="p-2.5 bg-red-50 text-red-600 rounded-xl">
                      <XCircle size={24} />
                    </div>
                  )}
                  <div>
                    <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2">
                      Persistent Baileys Bot Session (OTP + Fallback)
                      <span className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full bg-green-100 text-green-700">
                        <ShieldCheck size={12} /> Auto-Persistent
                      </span>
                    </h2>
                    <p className="text-sm text-gray-500">
                      {isConnected
                        ? `Connected${connectedPhone ? ` to +${connectedPhone}` : ''}${connectedName ? ` (${connectedName})` : ''}. Stays linked until manual disconnect.`
                        : `Status: ${status}`}
                    </p>
                  </div>
                </div>

                {isConnected ? (
                  confirmDisconnect ? (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={handleDisconnectBaileys}
                        disabled={isDisconnecting}
                        className="px-4 py-2 bg-red-600 text-white text-sm font-medium rounded-lg hover:bg-red-700"
                      >
                        {isDisconnecting ? 'Disconnecting...' : 'Confirm Disconnect'}
                      </button>
                      <button
                        onClick={() => setConfirmDisconnect(false)}
                        className="px-3 py-2 bg-gray-100 text-gray-700 text-sm font-medium rounded-lg"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setConfirmDisconnect(true)}
                      className="inline-flex items-center gap-2 px-4 py-2 bg-red-50 text-red-700 border border-red-200 text-sm font-medium rounded-lg hover:bg-red-100"
                    >
                      <PowerOff size={15} /> Disconnect
                    </button>
                  )
                ) : (
                  <button
                    onClick={handleResetQr}
                    disabled={isResetting}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-gray-900 text-white text-sm font-medium rounded-lg hover:bg-gray-800"
                  >
                    <RotateCcw size={15} /> Generate New QR
                  </button>
                )}
              </div>

              {!isConnected && (
                <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6 bg-gray-50/60">
                  <div className="flex flex-col items-center justify-center p-5 bg-white border border-gray-200 rounded-xl">
                    <h3 className="text-sm font-semibold text-gray-900 mb-2 flex items-center gap-1.5">
                      <QrCode size={16} /> Scan QR Code
                    </h3>
                    {qrCode ? (
                      <img src={qrCode} alt="WhatsApp QR Code" className="w-48 h-48 rounded-lg border" />
                    ) : (
                      <div className="w-48 h-48 flex items-center justify-center text-xs text-gray-400 border rounded-lg">
                        {errorMsg || 'Waiting for QR code...'}
                      </div>
                    )}
                  </div>
                  <div className="p-5 bg-white border border-gray-200 rounded-xl space-y-3">
                    <h3 className="text-sm font-semibold text-gray-900 flex items-center gap-1.5">
                      <Smartphone size={16} /> Link with 8-Digit Phone Code
                    </h3>
                    <form onSubmit={handleRequestPairingCode} className="flex gap-2">
                      <input
                        type="tel"
                        value={pairPhone}
                        onChange={(e) => setPairPhone(e.target.value)}
                        placeholder="919876543210"
                        className="flex-1 px-3 py-2 border border-gray-200 rounded-lg text-sm"
                      />
                      <button
                        type="submit"
                        disabled={isRequestingCode}
                        className="px-4 py-2 bg-emerald-600 text-white text-xs font-semibold rounded-lg"
                      >
                        {isRequestingCode ? '...' : 'Get Code'}
                      </button>
                    </form>
                    {pairingCode && (
                      <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-center font-mono text-xl font-bold tracking-widest text-emerald-800">
                        {pairingCode}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: BOT SETTINGS & SHOP-WISE ALERTS */}
      {activeTab === 'settings' && (
        <div className="space-y-6">
          {role === 'superadmin' && globalSettings && (
            <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm space-y-4">
              <h2 className="font-semibold text-gray-900">Global WhatsApp AI & Welcome Settings</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <label className="flex items-center justify-between p-3 bg-gray-50 rounded-xl">
                  <span className="font-medium text-gray-700">Enable Automated Bot</span>
                  <input
                    type="checkbox"
                    checked={globalSettings.botEnabled !== false}
                    onChange={(e) =>
                      setGlobalSettings({ ...globalSettings, botEnabled: e.target.checked })
                    }
                  />
                </label>
                <label className="flex items-center justify-between p-3 bg-gray-50 rounded-xl">
                  <span className="font-medium text-gray-700">Enable Gemini AI Support</span>
                  <input
                    type="checkbox"
                    checked={globalSettings.aiEnabled !== false}
                    onChange={(e) =>
                      setGlobalSettings({ ...globalSettings, aiEnabled: e.target.checked })
                    }
                  />
                </label>
                <label className="flex items-center justify-between p-3 bg-gray-50 rounded-xl">
                  <span className="font-medium text-gray-700">Auto-Notify Order Status Changes</span>
                  <input
                    type="checkbox"
                    checked={globalSettings.autoNotifyStatusChange !== false}
                    onChange={(e) =>
                      setGlobalSettings({ ...globalSettings, autoNotifyStatusChange: e.target.checked })
                    }
                  />
                </label>
                <label className="flex items-center justify-between p-3 bg-gray-50 rounded-xl">
                  <span className="font-medium text-gray-700">Enforce Customer Opt-In Consent</span>
                  <input
                    type="checkbox"
                    checked={globalSettings.consentRequired !== false}
                    onChange={(e) =>
                      setGlobalSettings({ ...globalSettings, consentRequired: e.target.checked })
                    }
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Welcome Message (English)</label>
                  <textarea
                    rows={3}
                    value={globalSettings.welcomeMessageEn || ''}
                    onChange={(e) =>
                      setGlobalSettings({ ...globalSettings, welcomeMessageEn: e.target.value })
                    }
                    className="w-full p-2.5 border border-gray-200 rounded-xl text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Welcome Message (Tamil)</label>
                  <textarea
                    rows={3}
                    value={globalSettings.welcomeMessageTa || ''}
                    onChange={(e) =>
                      setGlobalSettings({ ...globalSettings, welcomeMessageTa: e.target.value })
                    }
                    className="w-full p-2.5 border border-gray-200 rounded-xl text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">AI System Prompt (Grounded Store Rules)</label>
                <textarea
                  rows={3}
                  value={globalSettings.aiSystemPrompt || ''}
                  onChange={(e) =>
                    setGlobalSettings({ ...globalSettings, aiSystemPrompt: e.target.value })
                  }
                  className="w-full p-2.5 border border-gray-200 rounded-xl text-xs"
                />
              </div>

              <button
                onClick={() => handleSaveSettings(globalSettings)}
                disabled={savingSettings}
                className="px-4 py-2 bg-emerald-600 text-white text-sm font-semibold rounded-xl hover:bg-emerald-700"
              >
                {savingSettings ? 'Saving...' : 'Save Global Bot Settings'}
              </button>
            </div>
          )}

          {/* Shop-Wise WhatsApp Notification Numbers */}
          <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm space-y-4">
            <h2 className="font-semibold text-gray-900">Shop-Wise WhatsApp Notification Alerts</h2>
            <p className="text-xs text-gray-500">
              Each shop receives real-time WhatsApp alerts only for orders and return requests belonging to its shop.
            </p>
            {role === 'shopadmin' && shopAdminConfig ? (
              <div className="space-y-3 max-w-md">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">
                    Shop Order Alert WhatsApp Number
                  </label>
                  <input
                    type="tel"
                    placeholder="e.g. 919876543210"
                    value={shopAdminConfig.notifyPhone || ''}
                    onChange={(e) =>
                      setShopAdminConfig({ ...shopAdminConfig, notifyPhone: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm"
                  />
                </div>
                <button
                  onClick={() => handleSaveSettings(shopAdminConfig)}
                  disabled={savingSettings}
                  className="px-4 py-2 bg-emerald-600 text-white text-sm font-semibold rounded-xl"
                >
                  Save Shop Alert Number
                </button>
              </div>
            ) : (
              <div className="divide-y divide-gray-100">
                {shopsList.map((shop) => {
                  const cfg = shopConfigs.find((c) => c.shopId === shop.id) || {};
                  const currentVal = cfg.notifyPhone ?? shop.whatsapp ?? shop.phone ?? '';
                  return (
                    <div key={shop.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="font-semibold text-sm text-gray-900">{shop.name}</div>
                        <div className="text-xs text-gray-500">ID: {shop.id}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="tel"
                          defaultValue={currentVal}
                          id={`shop-wa-${shop.id}`}
                          placeholder="WhatsApp Alert Phone"
                          className="px-3 py-1.5 border border-gray-200 rounded-lg text-sm"
                        />
                        <button
                          onClick={() => {
                            const el = document.getElementById(`shop-wa-${shop.id}`) as HTMLInputElement;
                            handleSaveSettings({ shopId: shop.id, notifyPhone: el?.value || '' });
                          }}
                          className="px-3 py-1.5 bg-gray-900 text-white text-xs font-semibold rounded-lg"
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 6: MESSAGE TEMPLATES & COUPON OFFER BROADCAST */}
      {activeTab === 'templates' && role === 'superadmin' && (
        <div className="space-y-6">
          <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-gray-900">WhatsApp Notification Templates</h2>
              <button
                onClick={() => setShowNewTplForm(!showNewTplForm)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 text-white text-xs font-semibold rounded-lg"
              >
                <Plus size={14} /> Add Template
              </button>
            </div>

            {showNewTplForm && (
              <form onSubmit={handleCreateTemplate} className="p-4 bg-gray-50 rounded-xl grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  placeholder="template_name (snake_case)"
                  value={newTpl.name}
                  onChange={(e) => setNewTpl({ ...newTpl, name: e.target.value })}
                  required
                  className="px-3 py-2 bg-white border border-gray-200 rounded-lg text-xs"
                />
                <input
                  placeholder="Display Name"
                  value={newTpl.displayName}
                  onChange={(e) => setNewTpl({ ...newTpl, displayName: e.target.value })}
                  required
                  className="px-3 py-2 bg-white border border-gray-200 rounded-lg text-xs"
                />
                <textarea
                  placeholder="Template body with {{1}}, {{2}} placeholders"
                  value={newTpl.body}
                  onChange={(e) => setNewTpl({ ...newTpl, body: e.target.value })}
                  required
                  className="sm:col-span-2 px-3 py-2 bg-white border border-gray-200 rounded-lg text-xs"
                  rows={2}
                />
                <button type="submit" className="sm:col-span-2 py-2 bg-gray-900 text-white text-xs font-semibold rounded-lg">
                  Save Template
                </button>
              </form>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {templates.map((tpl) => (
                <div key={tpl.name} className="p-4 border border-gray-200 rounded-xl space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-gray-900">{tpl.displayName}</span>
                    <span className="px-2 py-0.5 text-[10px] font-bold bg-gray-100 text-gray-700 rounded">
                      {tpl.metaStatus}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-indigo-700">{tpl.name} ({tpl.category})</div>
                  <p className="text-xs text-gray-600 bg-gray-50 p-2.5 rounded-lg whitespace-pre-wrap">{tpl.body}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm space-y-3">
            <h2 className="font-semibold text-gray-900">Send Coupon Promotion to Opted-In Customers</h2>
            <div className="divide-y divide-gray-100">
              {coupons.filter((c) => c.isActive).map((c) => (
                <div key={c._id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <span className="font-bold text-sm text-gray-900">{c.code}</span>
                    <span className="ml-2 text-xs text-emerald-700 font-semibold">{c.discountPercent}% OFF</span>
                    {c.offerTitle && <div className="text-xs text-gray-500">{c.offerTitle}</div>}
                  </div>
                  <button
                    onClick={() => handleBroadcastCoupon(c._id, c.code)}
                    className="px-3 py-1.5 bg-indigo-600 text-white text-xs font-semibold rounded-lg hover:bg-indigo-700"
                  >
                    Broadcast Offer
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 7: MESSAGE LOGS & FAILED RETRIES */}
      {activeTab === 'logs' && (
        <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
          <div className="p-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold text-gray-900">Message Delivery History & Failed Retries</h2>
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Filter by phone..."
                value={logPhoneFilter}
                onChange={(e) => setLogPhoneFilter(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && fetchLogs()}
                className="px-3 py-1.5 border border-gray-200 rounded-lg text-xs"
              />
              <select
                value={logStatusFilter}
                onChange={(e) => setLogStatusFilter(e.target.value)}
                className="px-3 py-1.5 border border-gray-200 rounded-lg text-xs bg-white"
              >
                <option value="all">All Status</option>
                <option value="failed">Failed Only</option>
                <option value="sent">Sent</option>
                <option value="delivered">Delivered</option>
                <option value="read">Read</option>
                <option value="received">Received</option>
              </select>
              <button onClick={fetchLogs} className="px-3 py-1.5 bg-gray-900 text-white text-xs rounded-lg">
                Filter
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 text-gray-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Time</th>
                  <th className="px-4 py-3">Dir</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Channel</th>
                  <th className="px-4 py-3">Message</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {logs.map((l) => (
                  <tr key={l._id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 whitespace-nowrap text-gray-500">
                      {new Date(l.createdAt).toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 font-bold uppercase">{l.direction}</td>
                    <td className="px-4 py-3 font-mono">+{l.phone}</td>
                    <td className="px-4 py-3">{l.channel}</td>
                    <td className="px-4 py-3 max-w-xs truncate" title={l.body}>
                      {l.body}
                      {l.error && <div className="text-[10px] text-red-600 mt-0.5">{l.error}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full font-bold text-[10px] uppercase ${
                          l.status === 'failed'
                            ? 'bg-red-100 text-red-700'
                            : l.status === 'read' || l.status === 'delivered'
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-gray-100 text-gray-700'
                        }`}
                      >
                        {l.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {l.status === 'failed' && l.direction === 'out' && (
                        <button
                          onClick={() => handleRetryLog(l._id)}
                          className="px-2.5 py-1 bg-amber-100 text-amber-800 rounded font-semibold hover:bg-amber-200"
                        >
                          Retry
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
