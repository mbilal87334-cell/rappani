import React, { useEffect, useState } from 'react';
import {
  MessageSquare,
  RefreshCw,
  CheckCircle,
  XCircle,
  RotateCcw,
  Smartphone,
  PowerOff,
  ShieldCheck,
  QrCode,
} from 'lucide-react';
import { API_BASE } from '../../App';

export default function WhatsAppManager() {
  const [isConnected, setIsConnected] = useState(false);
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [status, setStatus] = useState<string>('initializing');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [connectedPhone, setConnectedPhone] = useState<string | null>(null);
  const [connectedName, setConnectedName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [isResetting, setIsResetting] = useState(false);
  const [isDisconnecting, setIsDisconnecting] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [pairPhone, setPairPhone] = useState('');
  const [pairingCode, setPairingCode] = useState<string | null>(null);
  const [isRequestingCode, setIsRequestingCode] = useState(false);

  const fetchStatus = async () => {
    try {
      const token = localStorage.getItem('adminToken');
      const res = await fetch(`${API_BASE}/admin/whatsapp/status`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || `Request failed (${res.status})`);
        setIsConnected(false);
        setQrCode(null);
        return;
      }
      setIsConnected(Boolean(data.connected));
      setQrCode(data.qr || null);
      setStatus(data.status || 'initializing');
      setErrorMsg(data.error || null);
      setConnectedPhone(data.phone || null);
      setConnectedName(data.name || null);
      if (data.connected) {
        setPairingCode(null);
      }
    } catch (err: any) {
      console.error('Failed to fetch WhatsApp status:', err);
      setErrorMsg(err?.message || 'Unable to reach server');
    } finally {
      setLoading(false);
    }
  };

  const handleResetSession = async () => {
    setIsResetting(true);
    setErrorMsg(null);
    setPairingCode(null);
    setConfirmDisconnect(false);
    try {
      const token = localStorage.getItem('adminToken');
      const res = await fetch(`${API_BASE}/admin/whatsapp/reset`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Failed to start WhatsApp connection');
      } else {
        setIsConnected(Boolean(data.connected));
        setQrCode(data.qr || null);
        setStatus(data.status || 'initializing');
        setTimeout(fetchStatus, 1500);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to connect WhatsApp session');
    } finally {
      setIsResetting(false);
    }
  };

  const handleDisconnect = async () => {
    setIsDisconnecting(true);
    setErrorMsg(null);
    setPairingCode(null);
    try {
      const token = localStorage.getItem('adminToken');
      const res = await fetch(`${API_BASE}/admin/whatsapp/disconnect`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Failed to disconnect WhatsApp session');
      } else {
        setIsConnected(false);
        setQrCode(null);
        setStatus(data.status || 'disconnected');
        setConnectedPhone(null);
        setConnectedName(null);
        setConfirmDisconnect(false);
        setTimeout(fetchStatus, 800);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to disconnect WhatsApp session');
    } finally {
      setIsDisconnecting(false);
    }
  };

  const handleRequestPairingCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pairPhone.trim()) return;
    setIsRequestingCode(true);
    setErrorMsg(null);
    setPairingCode(null);
    try {
      const token = localStorage.getItem('adminToken');
      const res = await fetch(`${API_BASE}/admin/whatsapp/pairing-code`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ phone: pairPhone.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || 'Failed to generate pairing code');
      } else {
        setPairingCode(data.code);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to generate pairing code');
    } finally {
      setIsRequestingCode(false);
    }
  };

  useEffect(() => {
    fetchStatus();
    // Poll every 2 seconds so QR and pairing status stay completely in sync
    const interval = setInterval(fetchStatus, 2000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="p-4 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-8">
        <h1 className="text-2xl sm:text-3xl font-black text-primary flex items-center gap-3">
          <MessageSquare className="w-8 h-8 text-green-500" />
          WhatsApp Bot Setup
        </h1>
        <div className="flex items-center gap-2">
          {!isConnected && status !== 'reconnecting' && (
            <button
              onClick={handleResetSession}
              disabled={isResetting}
              className="flex items-center gap-2 px-4 py-2 bg-amber-50 rounded-lg shadow-sm border border-amber-200 text-sm font-bold text-amber-800 hover:bg-amber-100 transition-colors disabled:opacity-50"
            >
              <RotateCcw className={`w-4 h-4 ${isResetting ? 'animate-spin' : ''}`} />
              {isResetting ? 'Generating QR...' : status === 'disconnected' ? 'Connect WhatsApp' : 'Generate New QR'}
            </button>
          )}
          <button
            onClick={() => {
              setLoading(true);
              fetchStatus();
            }}
            className="flex items-center gap-2 px-4 py-2 bg-white rounded-lg shadow-sm border border-neutral-200 text-sm font-bold text-neutral-600 hover:bg-neutral-50 transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-neutral-200 p-6 sm:p-8 max-w-2xl">
        <div className="flex flex-col items-center justify-center text-center">
          {isConnected ? (
            <div className="flex flex-col items-center space-y-4 py-8 w-full">
              <div className="w-24 h-24 bg-green-50 rounded-full flex items-center justify-center mb-2 border-8 border-green-100">
                <CheckCircle className="w-12 h-12 text-green-500" />
              </div>

              <span className="inline-flex items-center gap-1.5 text-xs font-bold bg-green-50 text-green-700 border border-green-200 px-3 py-1 rounded-full">
                <ShieldCheck className="w-4 h-4" />
                Permanent Connection Active (Until You Disconnect)
              </span>

              <h2 className="text-2xl font-bold text-neutral-800">WhatsApp is Connected!</h2>

              {(connectedPhone || connectedName) && (
                <div className="bg-neutral-50 border border-neutral-200 rounded-xl px-4 py-2.5 text-sm font-semibold text-neutral-800">
                  {connectedName ? `${connectedName} • ` : ''}
                  {connectedPhone ? `+${connectedPhone}` : ''}
                </div>
              )}

              <p className="text-neutral-500 max-w-md text-sm">
                Your session is saved securely in the cloud database. It will stay connected automatically (even across server restarts) until you explicitly click <b>Disconnect WhatsApp</b> below.
              </p>

              {/* Explicit Manual Disconnect Controls */}
              <div className="pt-4 w-full max-w-sm">
                {!confirmDisconnect ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDisconnect(true)}
                    className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 font-bold text-sm transition-colors cursor-pointer"
                  >
                    <PowerOff className="w-4 h-4" />
                    Disconnect WhatsApp
                  </button>
                ) : (
                  <div className="p-4 rounded-xl bg-red-50 border border-red-200 space-y-3">
                    <p className="text-xs font-bold text-red-800">
                      Confirm disconnecting? Your bot will stop until you scan a QR code again.
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmDisconnect(false)}
                        disabled={isDisconnecting}
                        className="flex-1 py-2 px-3 rounded-lg bg-white border border-neutral-300 text-neutral-700 text-xs font-bold hover:bg-neutral-50 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleDisconnect}
                        disabled={isDisconnecting}
                        className="flex-1 py-2 px-3 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                      >
                        {isDisconnecting ? 'Disconnecting...' : 'Yes, Disconnect'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : status === 'disconnected' ? (
            <div className="flex flex-col items-center space-y-4 py-10 w-full">
              <div className="w-16 h-16 bg-neutral-100 rounded-full flex items-center justify-center mb-2 border-4 border-neutral-200">
                <PowerOff className="w-8 h-8 text-neutral-500" />
              </div>
              <h2 className="text-xl font-bold text-neutral-800">WhatsApp Bot is Disconnected</h2>
              <p className="text-neutral-500 max-w-md text-sm">
                Click the button below to generate a new QR code and link your WhatsApp account. Once connected, it will stay connected until you click Disconnect.
              </p>
              {errorMsg && (
                <div className="text-xs font-medium text-red-600 bg-red-50 border border-red-200 px-3 py-2 rounded-lg max-w-md">
                  {errorMsg}
                </div>
              )}
              <button
                type="button"
                onClick={handleResetSession}
                disabled={isResetting}
                className="inline-flex items-center gap-2 px-6 py-3 bg-green-600 hover:bg-green-700 text-white font-bold text-sm rounded-xl shadow-md transition-colors disabled:opacity-50 cursor-pointer"
              >
                <QrCode className="w-4 h-4" />
                {isResetting ? 'Starting Connection...' : 'Connect WhatsApp'}
              </button>
            </div>
          ) : status === 'reconnecting' && !qrCode ? (
            <div className="flex flex-col items-center space-y-4 py-12">
              <div className="w-16 h-16 bg-green-50 rounded-full flex items-center justify-center mb-4 border-4 border-green-100">
                <RefreshCw className="w-8 h-8 text-green-600 animate-spin" />
              </div>
              <h2 className="text-xl font-bold text-neutral-800">Restoring WhatsApp Connection...</h2>
              <p className="text-neutral-500 max-w-md text-sm">
                {errorMsg || 'Automatically reconnecting using your saved cloud session. No need to scan again.'}
              </p>
              <button
                type="button"
                onClick={handleDisconnect}
                disabled={isDisconnecting}
                className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-red-600 hover:text-red-700 underline underline-offset-4 cursor-pointer"
              >
                <PowerOff className="w-3.5 h-3.5" />
                {isDisconnecting ? 'Disconnecting...' : 'Disconnect Instead'}
              </button>
            </div>
          ) : qrCode ? (
            <div className="flex flex-col items-center space-y-6 w-full">
              <h2 className="text-2xl font-bold text-neutral-800">Scan QR to Link WhatsApp</h2>
              <p className="text-neutral-500">
                Open WhatsApp on your phone, go to <b>Linked Devices</b>, and scan this QR code to activate the bot.
              </p>
              <div className="bg-white p-4 rounded-2xl shadow-md border border-neutral-100">
                <img src={qrCode} alt="WhatsApp QR Code" className="w-64 h-64 object-contain" />
              </div>
              <p className="text-xs text-neutral-400 font-medium">
                Once scanned, your session stays connected automatically until you click Disconnect.
              </p>
            </div>
          ) : (
            <div className="flex flex-col items-center space-y-4 py-12">
              <div className="w-16 h-16 bg-orange-50 rounded-full flex items-center justify-center mb-4 border-4 border-orange-100">
                <XCircle className="w-8 h-8 text-orange-500" />
              </div>
              <h2 className="text-xl font-bold text-neutral-800">
                {status === 'error' ? 'WhatsApp Connection Issue' : 'Initializing WhatsApp...'}
              </h2>
              <p className="text-neutral-500 max-w-md">
                Please wait while the server generates a new QR code. If it does not appear within 10 seconds, click <b>Generate New QR</b> above.
              </p>
              {errorMsg && (
                <div className="text-xs font-medium text-red-600 bg-red-50 border border-red-200 px-3 py-2 rounded-lg max-w-md">
                  {errorMsg}
                </div>
              )}
            </div>
          )}

          {!isConnected && status !== 'reconnecting' && (
            <div className="mt-6 pt-6 border-t border-neutral-100 w-full text-left">
              <h3 className="font-bold text-neutral-800 mb-1 flex items-center gap-2 text-sm">
                <Smartphone className="w-4 h-4 text-green-600" />
                Or Link with Phone Number (Alternative)
              </h3>
              <p className="text-xs text-neutral-500 mb-3">
                If QR scanning fails to connect, enter your WhatsApp number below and enter the 8-character code in WhatsApp → Linked Devices → Link with phone number instead.
              </p>
              <form onSubmit={handleRequestPairingCode} className="flex flex-col sm:flex-row gap-2">
                <input
                  type="tel"
                  placeholder="Enter 10-digit WhatsApp number (e.g. 8189940301)"
                  value={pairPhone}
                  onChange={e => setPairPhone(e.target.value)}
                  className="flex-1 px-3 py-2 border border-neutral-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-green-500"
                />
                <button
                  type="submit"
                  disabled={isRequestingCode || !pairPhone.trim()}
                  className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white text-sm font-bold rounded-lg transition-colors disabled:opacity-50 shrink-0"
                >
                  {isRequestingCode ? 'Getting Code...' : 'Get Pairing Code'}
                </button>
              </form>
              {pairingCode && (
                <div className="mt-3 p-3 bg-green-50 border border-green-200 rounded-xl flex items-center justify-between">
                  <span className="text-xs font-semibold text-green-800">Enter this code in WhatsApp:</span>
                  <span className="font-mono text-lg font-black tracking-widest text-green-900 select-all">
                    {pairingCode.match(/.{1,4}/g)?.join('-') || pairingCode}
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="mt-8 pt-6 border-t border-neutral-100 w-full text-left">
            <h3 className="font-bold text-neutral-800 mb-2">How does this work?</h3>
            <ul className="list-disc list-inside text-sm text-neutral-600 space-y-2">
              <li>It links your WhatsApp number securely as a Linked Device and saves credentials in MongoDB.</li>
              <li>Once linked, the bot automatically stays connected (even across server restarts) until you click <b>Disconnect WhatsApp</b>.</li>
              <li>When a customer places an order or an admin signs in, notifications are sent automatically.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
