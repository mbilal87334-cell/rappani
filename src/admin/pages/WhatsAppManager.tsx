import React, { useEffect, useState } from 'react';
import { MessageSquare, RefreshCw, CheckCircle, XCircle, RotateCcw } from 'lucide-react';
import { API_BASE } from '../../App';

export default function WhatsAppManager() {
  const [isConnected, setIsConnected] = useState(false);
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [status, setStatus] = useState<string>('initializing');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [isResetting, setIsResetting] = useState(false);

  const fetchStatus = async () => {
    try {
      const token = localStorage.getItem('adminToken');
      const res = await fetch(`${API_BASE}/admin/whatsapp/status`, {
        headers: { 'Authorization': `Bearer ${token}` }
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
    try {
      const token = localStorage.getItem('adminToken');
      const res = await fetch(`${API_BASE}/admin/whatsapp/reset`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Failed to reset session');
      } else {
        setIsConnected(Boolean(data.connected));
        setQrCode(data.qr || null);
        setStatus(data.status || 'initializing');
        setTimeout(fetchStatus, 1500);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to reset WhatsApp session');
    } finally {
      setIsResetting(false);
    }
  };

  useEffect(() => {
    fetchStatus();
    // Poll every 3 seconds to update QR code or connection status
    const interval = setInterval(fetchStatus, 3000);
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
          <button 
            onClick={handleResetSession}
            disabled={isResetting}
            className="flex items-center gap-2 px-4 py-2 bg-amber-50 rounded-lg shadow-sm border border-amber-200 text-sm font-bold text-amber-800 hover:bg-amber-100 transition-colors disabled:opacity-50"
          >
            <RotateCcw className={`w-4 h-4 ${isResetting ? 'animate-spin' : ''}`} />
            {isResetting ? 'Generating QR...' : 'Generate New QR'}
          </button>
          <button 
            onClick={() => { setLoading(true); fetchStatus(); }}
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
            <div className="flex flex-col items-center space-y-4 py-12">
              <div className="w-24 h-24 bg-green-50 rounded-full flex items-center justify-center mb-4 border-8 border-green-100">
                <CheckCircle className="w-12 h-12 text-green-500" />
              </div>
              <h2 className="text-2xl font-bold text-neutral-800">WhatsApp is Connected!</h2>
              <p className="text-neutral-500 max-w-md">
                Your WhatsApp number is successfully linked. The automated bot will now send order confirmations directly from your phone number.
              </p>
            </div>
          ) : qrCode ? (
            <div className="flex flex-col items-center space-y-6">
              <h2 className="text-2xl font-bold text-neutral-800">Scan QR to Link WhatsApp</h2>
              <p className="text-neutral-500">
                Open WhatsApp on your phone, go to <b>Linked Devices</b>, and scan this QR code to activate the bot.
              </p>
              <div className="bg-white p-4 rounded-2xl shadow-md border border-neutral-100">
                <img src={qrCode} alt="WhatsApp QR Code" className="w-64 h-64 object-contain" />
              </div>
              <p className="text-xs text-neutral-400 font-medium">QR Code refreshes automatically every 20 seconds.</p>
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

          <div className="mt-8 pt-6 border-t border-neutral-100 w-full text-left">
            <h3 className="font-bold text-neutral-800 mb-2">How does this work?</h3>
            <ul className="list-disc list-inside text-sm text-neutral-600 space-y-2">
              <li>It uses your existing WhatsApp number as a 'Linked Device'.</li>
              <li>When a customer places an order, an automated receipt is sent instantly.</li>
              <li>You can view all automated messages directly in your phone's WhatsApp app.</li>
              <li>Your phone must be connected to the internet occasionally to keep the session alive.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
