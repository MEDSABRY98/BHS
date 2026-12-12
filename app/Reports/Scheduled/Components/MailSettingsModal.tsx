'use client';

// Scheduled Reports → Mail settings: how the reports are sent, and (for admins who can edit) connecting
// or disconnecting the Zoho Mail mailbox with a Self Client code.

import { useEffect, useState } from 'react';
import { CheckCircle2, Link2, Loader2, Unlink, X } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import { connectZohoMail, disconnectZohoMail, getMailSettings, type MailSettings } from '../Service/ScheduledReportsService';

interface Props {
  canEdit: boolean;
  onClose: () => void;
  onChanged: (settings: MailSettings) => void;
}

const PROVIDER_LABEL: Record<'zoho' | 'smtp', string> = { zoho: 'Zoho Mail', smtp: 'SMTP' };

export default function MailSettingsModal({ canEdit, onClose, onChanged }: Props) {
  const [settings, setSettings] = useState<MailSettings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);

  useEffect(() => {
    let alive = true;
    getMailSettings()
      .then((s) => alive && setSettings(s))
      .catch((e: any) => alive && setLoadError(e?.message || 'Could not load the mail settings'));
    return () => {
      alive = false;
    };
  }, []);

  const apply = (s: MailSettings) => {
    setSettings(s);
    onChanged(s);
  };

  const connect = async () => {
    setBusy(true);
    try {
      const s = await connectZohoMail(code);
      apply(s);
      setCode('');
      toast.success(`Connected as ${s.from || 'the Zoho mailbox'}`);
    } catch (e: any) {
      toast.error(e?.message || 'Could not connect');
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    setBusy(true);
    try {
      apply(await disconnectZohoMail());
      setConfirmOff(false);
      toast.success('Zoho Mail disconnected');
    } catch (e: any) {
      toast.error(e?.message || 'Could not disconnect');
    } finally {
      setBusy(false);
    }
  };

  const ready = !!settings?.provider;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={() => !busy && onClose()}>
      <div className="w-full max-w-2xl max-h-[90vh] bg-white rounded-3xl shadow-2xl flex flex-col animate-in fade-in zoom-in-95 duration-200" onClick={(e) => e.stopPropagation()}>
        <div className="px-6 py-4 border-b border-slate-100 flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h3 className="text-lg font-black text-slate-900">Mail settings</h3>
            <p className="text-xs font-semibold text-slate-400 mt-0.5">The mailbox the scheduled reports are sent from</p>
          </div>
          <button onClick={onClose} disabled={busy} className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100" title="Close">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-5 overflow-y-auto flex-1 space-y-5">
          {loadError ? (
            <p className="rounded-xl bg-red-50 text-red-700 text-sm font-semibold px-4 py-3">{loadError}</p>
          ) : !settings ? (
            <div className="flex items-center justify-center py-10 text-slate-400">
              <Loader2 className="w-6 h-6 animate-spin" />
            </div>
          ) : (
            <>
              <div className="rounded-2xl border border-slate-200 p-5 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Sending mailbox</p>
                    <p className="text-lg font-black text-slate-900 mt-1 truncate">{ready ? settings.from : 'Not connected'}</p>
                    {settings.provider && <p className="text-xs font-semibold text-slate-400 mt-0.5">via {PROVIDER_LABEL[settings.provider]}</p>}
                  </div>
                  {ready ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-black shrink-0">
                      <CheckCircle2 className="w-4 h-4" /> Ready
                    </span>
                  ) : (
                    <span className="px-3 py-1.5 rounded-full bg-amber-50 text-amber-700 text-xs font-black shrink-0">Not ready</span>
                  )}
                </div>
                {settings.zohoConnected && (
                  <p className="text-xs font-semibold text-slate-500">
                    Zoho connected{settings.zohoConnectedBy ? ` by ${settings.zohoConnectedBy}` : ''}
                    {settings.zohoConnectedAt ? ` on ${new Date(settings.zohoConnectedAt).toLocaleDateString('en-GB')}` : ''}
                  </p>
                )}
                {canEdit && settings.zohoConnected && (
                  <div className="pt-1">
                    {confirmOff ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-600">Reports cannot be sent until a mailbox is connected again.</span>
                        <button onClick={() => setConfirmOff(false)} disabled={busy} className="h-9 px-4 rounded-xl border border-slate-200 text-sm font-bold text-slate-600 hover:bg-slate-50">
                          Cancel
                        </button>
                        <button onClick={() => void disconnect()} disabled={busy} className="h-9 px-4 rounded-xl bg-red-600 text-white text-sm font-bold inline-flex items-center gap-2 disabled:opacity-40">
                          {busy && <Loader2 className="w-4 h-4 animate-spin" />} Disconnect
                        </button>
                      </div>
                    ) : (
                      <button onClick={() => setConfirmOff(true)} disabled={busy} className="h-9 px-4 rounded-xl border border-red-200 text-sm font-bold text-red-600 hover:bg-red-50 inline-flex items-center gap-1.5">
                        <Unlink className="w-4 h-4" /> Disconnect Zoho
                      </button>
                    )}
                  </div>
                )}
              </div>

              {canEdit ? (
                <div className="rounded-2xl border border-slate-200 p-5 space-y-4">
                  <p className="font-black text-slate-900">{settings.zohoConnected ? 'Connect another Zoho mailbox' : 'Connect a Zoho mailbox'}</p>
                  {!settings.zohoClientReady && (
                    <p className="rounded-xl bg-amber-50 text-amber-800 text-sm font-semibold px-4 py-3">
                      Add ZOHO_CLIENT_ID and ZOHO_CLIENT_SECRET in the hosting Environment Variables first, then redeploy.
                    </p>
                  )}
                  <ol className="list-decimal pl-5 space-y-1.5 text-sm text-slate-600">
                    <li>
                      Sign in to <b>api-console.zoho.{settings.zohoDc}</b> with the account of the mailbox.
                    </li>
                    <li>
                      Open <b>Self Client</b> → <b>Generate Code</b>.
                    </li>
                    <li>
                      Scope: <code className="px-1.5 py-0.5 rounded bg-slate-100 text-xs font-bold">{settings.zohoScopes}</code> · Time: 10 minutes.
                    </li>
                    <li>Copy the code, paste it here and press Connect.</li>
                  </ol>
                  <div className="flex flex-col sm:flex-row gap-3">
                    <input
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      placeholder="1000.xxxxxxxx.xxxxxxxx"
                      className="flex-1 h-11 px-4 rounded-xl border border-slate-200 text-sm font-mono outline-none focus:border-[#D4AF37] focus:ring-4 focus:ring-[#D4AF37]/15"
                    />
                    <button
                      onClick={() => void connect()}
                      disabled={busy || !code.trim() || !settings.zohoClientReady}
                      className="h-11 px-6 rounded-xl bg-[#0a0f1d] text-[#D4AF37] text-sm font-black inline-flex items-center justify-center gap-2 disabled:opacity-40"
                    >
                      {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Link2 className="w-4 h-4" />} Connect
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-sm font-semibold text-slate-400">You can see the mail status, but only admins who can edit can connect a mailbox.</p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
