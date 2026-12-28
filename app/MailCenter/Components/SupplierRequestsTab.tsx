'use client';

// Supplier Statement: asks each supplier for HIS statement of account (our account at his side) for reconciliation.
// Suppliers come from the database (bhs_SUPPLIERS) with the emails saved on them (DataBase → Suppliers).
// Tick the suppliers and press Send: each one gets the request email.
// The CC button keeps the people copied on every request (saved for everyone).

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Loader2, Mail, Plus, Search, Send, Trash2, Users } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import NoData from '@/app/Components/DataState/NoDataTab';
import NiceSelect from '@/app/Reports/Scheduled/Components/NiceSelect';
import Modal from './Modal';
import { getSupplierCc, saveSupplierCc, sendSupplierRequest } from '../Service/MailService';
import { unwrap, type MailLogRow, type MailStatus, type MailTemplate, type SupplierRequestItem } from '../Utils/MailTypes';

/** Zoho refuses a mailbox that sends too fast ("550 5.4.6 Unusual sending activity"): wait between emails, and stop the run when it says so */
const SEND_GAP_MS = 4000;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const isSendingLimit = (msg: string) => /unusual sending activity|5\.4\.6|sending limit|too many (messages|emails)|rate limit/i.test(msg);

interface SupplierRequestsTabProps {
  status: MailStatus | null;
  items: SupplierRequestItem[] | null;
  templates: MailTemplate[];
  onSent: (row: MailLogRow) => void;
  /** the page title row: Send goes there (createPortal) */
  headerEl: HTMLDivElement | null;
  active: boolean;
}

const label = 'block text-[10px] font-black uppercase tracking-[0.18em] text-slate-400 mb-2';

export default function SupplierRequestsTab({ status, items, templates, onSent, headerEl, active }: SupplierRequestsTabProps) {
  const [search, setSearch] = useState('');
  const [onlyWithEmail, setOnlyWithEmail] = useState(true);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [emailsOf, setEmailsOf] = useState<SupplierRequestItem | null>(null);
  const [templateId, setTemplateId] = useState(''); // the template to send (must be chosen)
  const [confirm, setConfirm] = useState(false);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(0);
  const [sent, setSent] = useState<Record<string, 'ok' | 'failed'>>({});
  const [cc, setCc] = useState<string[] | null>(null); // saved CC list, null = not loaded
  const [ccDraft, setCcDraft] = useState<string[] | null>(null); // the list being edited
  const [savingCc, setSavingCc] = useState(false);

  useEffect(() => {
    if (!active || cc) return;
    getSupplierCc()
      .then((r) => setCc(unwrap(r)))
      .catch((e: any) => toast.error(e?.message || 'Could not load the CC list'));
  }, [active, cc]);

  const saveCc = async () => {
    if (!ccDraft) return;
    setSavingCc(true);
    try {
      setCc(unwrap(await saveSupplierCc(ccDraft.map((e) => e.trim()).filter(Boolean))));
      setCcDraft(null);
      toast.success('Saved');
    } catch (e: any) {
      toast.error(e?.message || 'Could not save');
    } finally {
      setSavingCc(false);
    }
  };

  const withEmail = useMemo(() => (items || []).filter((s) => s.emails.length), [items]);
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (onlyWithEmail ? withEmail : items || []).filter((s) => !q || s.name.toLowerCase().includes(q) || s.id.toLowerCase().includes(q) || s.emails.some((e) => e.toLowerCase().includes(q)));
  }, [items, withEmail, onlyWithEmail, search]);

  const sendable = rows.filter((s) => s.emails.length);
  const allPicked = sendable.length > 0 && sendable.every((s) => picked.has(s.key));
  const toggleAll = () =>
    setPicked((p) => {
      const next = new Set(p);
      sendable.forEach((s) => (allPicked ? next.delete(s.key) : next.add(s.key)));
      return next;
    });
  const toggle = (key: string) =>
    setPicked((p) => {
      const next = new Set(p);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const chosen = (items || []).filter((s) => picked.has(s.key));

  const run = async () => {
    setConfirm(false);
    setRunning(true);
    setDone(0);
    let ok = 0;
    for (let i = 0; i < chosen.length; i++) {
      const s = chosen[i];
      try {
        onSent(unwrap(await sendSupplierRequest({ id: s.id, templateId })));
        ok++;
        setSent((p) => ({ ...p, [s.key]: 'ok' }));
        setPicked((p) => {
          const next = new Set(p);
          next.delete(s.key);
          return next;
        });
      } catch (e: any) {
        setSent((p) => ({ ...p, [s.key]: 'failed' }));
        const msg = String(e?.message || 'Could not send');
        toast.error(`${s.name}: ${msg}`);
        if (isSendingLimit(msg)) {
          toast.error('Zoho paused sending from this mailbox. The run was stopped — the rest are still ticked; try again in 30–60 minutes.');
          break;
        }
      }
      setDone(i + 1);
      if (i < chosen.length - 1) await pause(SEND_GAP_MS);
    }
    setRunning(false);
    if (ok) toast.success(`${ok} of ${chosen.length} sent`);
  };

  const header =
    active && headerEl && items
      ? createPortal(
          <div className="flex items-center gap-2">
          <button
            onClick={() => setCcDraft(cc?.length ? [...cc] : [''])}
            disabled={!cc || running}
            title={cc?.length ? `CC: ${cc.join(', ')}` : 'CC on every supplier email'}
            aria-label="CC"
            className="relative w-11 h-11 shrink-0 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 flex items-center justify-center disabled:opacity-50"
          >
            <Users className="w-4 h-4" />
            {!!cc?.length && <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-black text-[#C4A052] text-[9px] font-black flex items-center justify-center">{cc.length}</span>}
          </button>
          <button
            onClick={() => {
              if (!chosen.length) return toast.error('Tick the suppliers first');
              if (!templateId) return toast.error('Choose a template first');
              setConfirm(true);
            }}
            disabled={running}
            className="h-11 px-5 rounded-xl bg-black text-[#C4A052] text-sm font-bold flex items-center gap-2 disabled:opacity-50"
          >
            {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            {running ? `Sending ${done} / ${chosen.length}` : `Send${chosen.length ? ` (${chosen.length})` : ''}`}
          </button>
          </div>,
          headerEl,
        )
      : null;

  if (!items) return null; // the page shows the loader

  const th = 'py-4 px-3 text-center';
  const td = 'py-3 px-3 text-center align-middle';

  return (
    <div className="space-y-5">
      {header}

      {status && (status.problem || !status.connected) && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" /> {status.problem || 'The finance mailbox is not connected yet. The admin connects it from Settings.'}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-3 flex flex-col md:flex-row gap-3">
        <div className="grid grid-cols-2 gap-1 w-full md:w-[24rem] rounded-xl bg-slate-100 p-1 shrink-0">
          {(
            [
              [true, 'With email', withEmail.length],
              [false, 'All suppliers', items.length],
            ] as [boolean, string, number][]
          ).map(([only, l, n]) => (
            <button
              key={l}
              onClick={() => setOnlyWithEmail(only)}
              className={`w-full min-w-0 h-9 px-2 rounded-lg text-sm font-bold whitespace-nowrap transition-all ${onlyWithEmail === only ? 'bg-black text-[#C4A052] shadow' : 'text-slate-500 hover:text-slate-800'}`}
            >
              {l} <span className="opacity-60">({n})</span>
            </button>
          ))}
        </div>
        <div className="md:w-72 shrink-0">
          <NiceSelect
            value={templateId}
            onChange={setTemplateId}
            disabled={running}
            searchPlaceholder="Search template..."
            options={templates.map((t) => ({ value: t.ID, label: t.NAME }))}
            className={templateId ? '' : '!text-slate-400'}
          />
        </div>
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search supplier, ID, email…"
            dir="auto"
            className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-4 focus:ring-[#C4A052]/15 focus:border-[#C4A052]"
          />
        </div>
      </div>

      <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#0a0f1d] text-[11px] font-black uppercase tracking-[0.15em] text-[#C4A052]">
                <th className={`${th} w-12`}>
                  <input type="checkbox" checked={allPicked} onChange={toggleAll} disabled={running || !sendable.length} className="w-4 h-4 accent-[#C4A052] align-middle" title="Tick all with an email" />
                </th>
                <th className={`${th} w-14`}>#</th>
                <th className={th}>Supplier ID</th>
                <th className={th}>Supplier</th>
                <th className={th}>Emails</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {rows.length === 0 ? (
                <NoData isTable colSpan={5} title={search ? 'NO MATCHING SUPPLIERS' : onlyWithEmail ? 'NO SUPPLIERS WITH EMAILS — ADD THEM IN DATABASE → SUPPLIERS' : 'NO SUPPLIERS'} />
              ) : (
                rows.map((s, i) => {
                  const state = sent[s.key];
                  return (
                    <tr key={s.key} className={`hover:bg-slate-50/70 transition-colors ${picked.has(s.key) ? 'bg-amber-50/40' : ''}`}>
                      <td className={td}>
                        <input
                          type="checkbox"
                          checked={picked.has(s.key)}
                          onChange={() => toggle(s.key)}
                          disabled={running || !s.emails.length}
                          className="w-4 h-4 accent-black align-middle disabled:opacity-30"
                          title={s.emails.length ? '' : 'No email saved'}
                        />
                      </td>
                      <td className={`${td} font-bold text-slate-400 tabular-nums`}>{i + 1}</td>
                      <td className={`${td} font-mono text-xs font-bold text-slate-500`}>{s.id}</td>
                      <td className={td}>
                        <p className="font-bold text-slate-800" dir="auto">
                          {s.name}
                          {state === 'ok' && <span className="ml-2 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[10px] font-black align-middle">SENT</span>}
                          {state === 'failed' && <span className="ml-2 px-2 py-0.5 rounded-md bg-red-50 text-red-600 text-[10px] font-black align-middle">FAILED</span>}
                          {!s.emails.length && <span className="ml-2 px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 text-[10px] font-black align-middle">NO EMAIL</span>}
                        </p>
                      </td>
                      <td className={td}>
                        <button
                          onClick={() => setEmailsOf(s)}
                          className={`relative w-9 h-9 mx-auto flex items-center justify-center rounded-lg ${s.emails.length ? 'text-indigo-600 hover:bg-indigo-50' : 'text-slate-300 hover:bg-slate-100'}`}
                          title={s.emails.length ? s.emails.join(', ') : 'No email saved'}
                        >
                          <Mail className="w-4 h-4" />
                          {s.emails.length > 0 && <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-indigo-600 text-white text-[9px] font-black flex items-center justify-center">{s.emails.length}</span>}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* emails of the supplier */}
      <Modal open={!!emailsOf} title={emailsOf?.name || ''} subtitle="One email to all of these addresses" width="max-w-md" onClose={() => setEmailsOf(null)}>
        {emailsOf && (
          <div className="space-y-4">
            {emailsOf.emails.length ? (
              <div>
                <span className={label}>To</span>
                <ul className="space-y-2">
                  {emailsOf.emails.map((e) => (
                    <li key={e} className="px-4 py-2.5 rounded-xl bg-slate-50 text-sm font-semibold text-slate-700 break-all">
                      {e}
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-sm font-semibold text-slate-400">No email saved for this supplier. Add it in DataBase → Suppliers.</p>
            )}
          </div>
        )}
      </Modal>

      {/* saved CC list */}
      <Modal
        open={!!ccDraft}
        title="CC"
        subtitle="Copied on every supplier statement request"
        width="max-w-md"
        onClose={() => !savingCc && setCcDraft(null)}
        footer={
          <div className="grid grid-cols-2 gap-3 w-full">
            <button onClick={() => setCcDraft(null)} disabled={savingCc} className="h-11 rounded-xl border border-slate-200 text-sm font-bold text-slate-600 hover:bg-slate-50">
              Cancel
            </button>
            <button onClick={() => void saveCc()} disabled={savingCc} className="h-11 rounded-xl bg-black text-[#C4A052] text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50">
              {savingCc && <Loader2 className="w-4 h-4 animate-spin" />} Save
            </button>
          </div>
        }
      >
        {ccDraft && (
          <div className="space-y-3">
            {ccDraft.map((email, i) => (
              <div key={i} className="flex items-center gap-2">
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setCcDraft(ccDraft.map((x, n) => (n === i ? e.target.value : x)))}
                  placeholder="name@company.com"
                  className="flex-1 min-w-0 h-11 px-3 rounded-xl border border-slate-200 text-sm font-semibold focus:outline-none focus:ring-4 focus:ring-[#C4A052]/15 focus:border-[#C4A052]"
                />
                <button type="button" onClick={() => setCcDraft(ccDraft.filter((_, n) => n !== i))} title="Delete" aria-label="Delete" className="w-11 h-11 shrink-0 flex items-center justify-center rounded-xl border border-slate-200 text-slate-400 hover:text-red-600 hover:bg-red-50">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
            <button type="button" onClick={() => setCcDraft([...ccDraft, ''])} className="w-full h-11 rounded-xl border border-dashed border-slate-300 text-sm font-bold text-slate-500 hover:bg-slate-50 flex items-center justify-center gap-2">
              <Plus className="w-4 h-4" /> Add email
            </button>
          </div>
        )}
      </Modal>

      {/* confirm */}
      <Modal
        open={confirm}
        title={`Send ${chosen.length} request${chosen.length === 1 ? '' : 's'}?`}
        subtitle={`Template: ${templates.find((t) => t.ID === templateId)?.NAME || '—'}`}
        width="max-w-lg"
        onClose={() => setConfirm(false)}
        footer={
          <div className="grid grid-cols-2 gap-3 w-full">
            <button onClick={() => setConfirm(false)} className="h-11 rounded-xl border border-slate-200 text-sm font-bold text-slate-600 hover:bg-slate-50">
              Cancel
            </button>
            <button onClick={() => void run()} className="h-11 rounded-xl bg-black text-[#C4A052] text-sm font-bold flex items-center justify-center gap-2">
              <Send className="w-4 h-4" /> Send
            </button>
          </div>
        }
      >
        {!!cc?.length && (
          <p className="mb-3 px-4 py-2.5 rounded-xl bg-slate-50 text-xs font-semibold text-slate-600 break-all">CC: {cc.join(', ')}</p>
        )}
        <ul className="divide-y divide-slate-100 text-sm">
          {chosen.map((s) => (
            <li key={s.key} className="py-2.5 flex items-center justify-between gap-3">
              <span className="font-bold text-slate-800 truncate" dir="auto">
                {s.name}
              </span>
              <span className="text-xs font-semibold text-slate-400 whitespace-nowrap">
                {s.emails.length} email{s.emails.length === 1 ? '' : 's'}
              </span>
            </li>
          ))}
        </ul>
      </Modal>
    </div>
  );
}
