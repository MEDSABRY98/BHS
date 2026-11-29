'use client';

// New / edit scheduled report (its own sub page, not a popup).

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, CalendarClock, CalendarDays, Check, ChevronDown, ChevronUp, Clock, FileBarChart, Loader2, Mail, Plus, Send, UserRound, X } from 'lucide-react';
import NiceSelect from './NiceSelect';
import MultiSelect, { type MultiOption } from './MultiSelect';
import { toast } from '@/app/Components/Notification';
import {
  EMAIL_RE,
  REPORT_PERIODS,
  REPORT_TYPES,
  TIME_RE,
  WEEK_DAYS,
  type ReportPeriodId,
  type ScheduledReport,
  type ScheduledReportInput,
} from '../Utils/Types';
import { listReportSalespersons, saveScheduledReport, sendScheduledReportNow } from '../Service/ScheduledReportsService';

interface Props {
  report: ScheduledReport | null; // null = new
  canEdit: boolean;
  onClose: () => void;
  onSaved: (r: ScheduledReport) => void;
  onSent: () => void;
}

const label = 'block text-[11px] font-black uppercase tracking-[0.15em] text-slate-400 mb-2';
const input =
  'w-full h-11 px-3 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-900 outline-none focus:border-[#D4AF37] focus:ring-4 focus:ring-[#D4AF37]/15 disabled:bg-slate-50';

export default function ReportModal({ report, canEdit, onClose, onSaved, onSent }: Props) {
  const [form, setForm] = useState<ScheduledReportInput>(() =>
    report
      ? { id: report.id, name: report.name, reportType: report.reportType, recipients: report.recipients, sendTime: report.sendTime, days: report.days, period: report.period, enabled: report.enabled }
      : { name: '', reportType: REPORT_TYPES[0].id, recipients: [], sendTime: '09:00', days: [0, 1, 2, 3, 4, 6], period: 'yesterday', enabled: true },
  );
  const [emailDraft, setEmailDraft] = useState('');
  const [draftScopes, setDraftScopes] = useState<string[]>([]); // [] = all salespersons
  const [salespersons, setSalespersons] = useState<{ id: string; name: string }[]>([]);
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const busy = saving || sending;
  const readOnly = !canEdit;

  useEffect(() => {
    if (!report) setTimeout(() => nameRef.current?.focus(), 50);
  }, [report]);

  useEffect(() => {
    listReportSalespersons()
      .then(setSalespersons)
      .catch(() => setSalespersons([]));
  }, []);

  const scopeOptions: MultiOption[] = salespersons.map((sp) => ({ value: sp.id, label: sp.name, hint: 'Only his own data', icon: <UserRound className="w-4 h-4 text-amber-600 shrink-0" /> }));
  /** options of one row: the known salespersons + any saved id that is no longer in the list */
  const optionsFor = (ids: string[]): MultiOption[] => [
    ...scopeOptions,
    ...ids.filter((id) => !salespersons.some((sp) => sp.id === id)).map((id) => ({ value: id, label: id, icon: <UserRound className="w-4 h-4 text-amber-600 shrink-0" /> })),
  ];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const set = <K extends keyof ScheduledReportInput>(k: K, v: ScheduledReportInput[K]) => setForm((f) => ({ ...f, [k]: v }));

  /** adds the emails with the picked salespersons (one entry per salesperson; none picked = all salespersons) */
  const merge = (list: ScheduledReportInput['recipients'], emails: string[], scopes: string[]) => {
    const out = [...list];
    const ids: (string | null)[] = scopes.length ? scopes : [null];
    for (const email of emails) for (const id of ids) if (!out.some((x) => x.email === email && (x.salespersonId || null) === id)) out.push({ email, salespersonId: id });
    return out;
  };

  /** the list grouped by email: one row per email with all its salespersons */
  const rows = (() => {
    const map = new Map<string, string[]>();
    for (const r of form.recipients) {
      if (!map.has(r.email)) map.set(r.email, []);
      if (r.salespersonId) map.get(r.email)!.push(r.salespersonId);
    }
    return [...map].map(([email, ids]) => ({ email, ids }));
  })();

  /** moves an email one place up (-1) or down (+1); all its entries move with it */
  const moveEmail = (email: string, dir: -1 | 1) =>
    setForm((f) => {
      const order = [...new Set(f.recipients.map((x) => x.email))];
      const i = order.indexOf(email);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= order.length) return f;
      [order[i], order[j]] = [order[j], order[i]];
      return { ...f, recipients: [...f.recipients].sort((a, b) => order.indexOf(a.email) - order.indexOf(b.email)) };
    });

  /** replaces everything an email receives with the picked salespersons ([] = all) */
  const setScopes = (email: string, ids: string[]) =>
    setForm((f) => ({ ...f, recipients: [...f.recipients.filter((x) => x.email !== email), ...(ids.length ? ids : [null]).map((id) => ({ email, salespersonId: id }))] }));

  /** adds every email in the text (comma / space / ; / new line separated) with the picked scope. Returns false if one is not valid. */
  const addEmails = (text: string): boolean => {
    const parts = text.split(/[\s,;]+/).map((p) => p.trim().toLowerCase()).filter(Boolean);
    if (!parts.length) return true;
    const bad = parts.filter((p) => !EMAIL_RE.test(p));
    const good = parts.filter((p) => EMAIL_RE.test(p));
    if (good.length) setForm((f) => ({ ...f, recipients: merge(f.recipients, good, draftScopes) }));
    if (bad.length) {
      toast.error(`Not a valid email: ${bad.join(', ')}`);
      setEmailDraft(bad.join(', '));
      return false;
    }
    setEmailDraft('');
    return true;
  };

  const toggleDay = (d: number) => set('days', form.days.includes(d) ? form.days.filter((x) => x !== d) : [...form.days, d].sort());

  const save = async () => {
    if (busy || readOnly) return;
    if (emailDraft.trim() && !addEmails(emailDraft)) return;
    const recipients = emailDraft.trim()
      ? merge(form.recipients, emailDraft.split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean), draftScopes)
      : form.recipients;
    if (!form.name.trim()) return toast.error('Enter a name for the report');
    if (!recipients.length) return toast.error('Add at least one email');
    if (!TIME_RE.test(form.sendTime)) return toast.error('Pick the send time');
    if (!form.days.length) return toast.error('Pick at least one day');
    setSaving(true);
    try {
      const saved = await saveScheduledReport({ ...form, recipients });
      toast.success(report ? 'Report updated' : 'Report scheduled');
      onSaved(saved);
    } catch (err: any) {
      toast.error(err?.message || 'Could not save');
    } finally {
      setSaving(false);
    }
  };

  const sendNow = async () => {
    if (!report || busy) return;
    setSending(true);
    try {
      const res = await sendScheduledReportNow(report.id);
      if (res.status === 'sent') toast.success(`Sent — ${res.message || ''}`);
      else if (res.status === 'skipped') toast.warning(res.message || 'Nothing to send');
      else toast.error(res.message || 'Could not send');
      onSent();
    } catch (err: any) {
      toast.error(err?.message || 'Could not send');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="animate-in fade-in duration-300">
      <div className="w-full max-w-3xl mx-auto bg-white rounded-3xl shadow-sm border border-slate-200/60 flex flex-col">
        <div className="flex items-center justify-between gap-3 px-6 py-5 border-b border-slate-100">
          <div className="flex items-center gap-3 min-w-0">
            <button type="button" onClick={onClose} disabled={busy} title="Back to the reports" className="w-10 h-10 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 flex items-center justify-center shrink-0 disabled:opacity-50">
              <ArrowLeft className="w-5 h-5" />
            </button>
            <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#D4AF37] to-[#B8860B] text-white flex items-center justify-center shadow-lg shadow-[#D4AF37]/30 shrink-0">
              <CalendarClock className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <p className="text-lg font-black text-slate-900 truncate">{report ? report.name : 'New Scheduled Report'}</p>
              <p className="text-[11px] font-bold text-slate-400">Sent automatically by email · Dubai time</p>
            </div>
          </div>
        </div>

        <div className="p-6 space-y-5">
          <div>
            <label className={label}>Name</label>
            <input ref={nameRef} value={form.name} disabled={readOnly} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Daily sales — managers" className={input} dir="auto" />
          </div>

          <div>
            <label className={label}>Report</label>
            <div className="grid gap-2">
              {REPORT_TYPES.map((t) => {
                const sel = form.reportType === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    disabled={readOnly}
                    onClick={() => set('reportType', t.id)}
                    className={`flex items-center gap-3 p-3 rounded-2xl border text-left transition-all ${sel ? 'border-[#D4AF37] bg-amber-50/60 ring-4 ring-[#D4AF37]/10' : 'border-slate-200 hover:border-slate-300'}`}
                  >
                    <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${sel ? 'bg-[#0a0f1d] text-[#D4AF37]' : 'bg-slate-100 text-slate-500'}`}>
                      <FileBarChart className="w-4 h-4" />
                    </span>
                    <span className="flex-1 min-w-0 text-sm font-black text-slate-900 truncate">{t.label}</span>
                    {sel && <Check className="w-5 h-5 text-[#B8860B] shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className={label}>Send time (Dubai)</label>
              <div className="relative">
                <Clock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input type="time" value={form.sendTime} disabled={readOnly} onChange={(e) => set('sendTime', e.target.value)} className={`${input} pl-9`} />
              </div>
            </div>
            <div>
              <label className={label}>Period</label>
              <NiceSelect
                value={form.period}
                disabled={readOnly}
                onChange={(v) => set('period', v as ReportPeriodId)}
                options={REPORT_PERIODS.map((p) => ({ value: p.id, label: p.label, icon: <CalendarDays className="w-4 h-4 text-slate-400 shrink-0" /> }))}
              />
            </div>
          </div>

          <div>
            <label className={label}>Days</label>
            <div className="grid grid-cols-7 gap-1.5">
              {WEEK_DAYS.map((d) => {
                const on = form.days.includes(d.id);
                return (
                  <button
                    key={d.id}
                    type="button"
                    disabled={readOnly}
                    onClick={() => toggleDay(d.id)}
                    title={d.label}
                    className={`h-10 rounded-xl text-xs font-black transition-all ${on ? 'bg-[#0a0f1d] text-[#D4AF37] shadow-sm' : 'bg-slate-100 text-slate-400 hover:text-slate-600'}`}
                  >
                    {d.short}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className={label}>Send to ({rows.length})</label>
            {!readOnly && (
              // same side padding + border as the list below, so the dropdowns line up exactly
              <div className="flex flex-col sm:flex-row gap-2 sm:px-3 border border-transparent">
                <div className="relative flex-1 min-w-0">
                  <Mail className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <input
                    value={emailDraft}
                    onChange={(e) => setEmailDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (['Enter', ',', ';', ' '].includes(e.key) && emailDraft.trim()) {
                        e.preventDefault();
                        addEmails(emailDraft);
                      }
                    }}
                    onPaste={(e) => {
                      const text = e.clipboardData.getData('text');
                      if (/[\s,;]/.test(text.trim())) {
                        e.preventDefault();
                        addEmails(text);
                      }
                    }}
                    placeholder="Type an email and press Enter"
                    className={`${input} pl-9`}
                  />
                </div>
                <div className="w-full sm:w-60 shrink-0">
                  <MultiSelect value={draftScopes} onChange={setDraftScopes} options={scopeOptions} searchPlaceholder="Search salesperson..." />
                </div>
                <button
                  type="button"
                  onClick={() => emailDraft.trim() && addEmails(emailDraft)}
                  disabled={!emailDraft.trim()}
                  title="Add"
                  className="w-11 h-11 rounded-xl bg-[#0a0f1d] text-[#D4AF37] flex items-center justify-center shrink-0 disabled:opacity-40 self-end sm:self-auto"
                >
                  <Plus className="w-5 h-5" />
                </button>
              </div>
            )}
            {rows.length > 0 && (
              <div className="mt-2 rounded-2xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
                {rows.map((rc, idx) => (
                  <div key={rc.email} className="flex items-center gap-2 px-3 py-2 bg-white">
                    {!readOnly && (
                      <div className="flex flex-col shrink-0">
                        <button type="button" onClick={() => moveEmail(rc.email, -1)} disabled={idx === 0} title="Move up" className="w-6 h-5 rounded text-slate-400 hover:bg-slate-100 hover:text-slate-800 flex items-center justify-center disabled:opacity-25 disabled:hover:bg-transparent">
                          <ChevronUp className="w-4 h-4" />
                        </button>
                        <button type="button" onClick={() => moveEmail(rc.email, 1)} disabled={idx === rows.length - 1} title="Move down" className="w-6 h-5 rounded text-slate-400 hover:bg-slate-100 hover:text-slate-800 flex items-center justify-center disabled:opacity-25 disabled:hover:bg-transparent">
                          <ChevronDown className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                    <Mail className="w-4 h-4 text-slate-400 shrink-0" />
                    <span className="flex-1 min-w-0 truncate text-sm font-bold text-slate-800" title={rc.email}>
                      {rc.email}
                    </span>
                    <div className="w-44 sm:w-60 shrink-0">
                      <MultiSelect value={rc.ids} disabled={readOnly} onChange={(ids) => setScopes(rc.email, ids)} options={optionsFor(rc.ids)} searchPlaceholder="Search salesperson..." />
                    </div>
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => set('recipients', form.recipients.filter((x) => x.email !== rc.email))}
                        className="w-11 h-11 rounded-xl flex items-center justify-center text-slate-300 hover:bg-slate-100 hover:text-slate-700 shrink-0"
                        title="Remove"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <label className={`flex items-center justify-between gap-3 p-3 rounded-2xl border border-slate-200 ${readOnly ? '' : 'cursor-pointer'}`}>
            <span>
              <span className="block text-sm font-black text-slate-900">Enabled</span>
              <span className="block text-xs font-semibold text-slate-400">When off, the report is kept but not sent</span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={form.enabled}
              disabled={readOnly}
              onClick={() => set('enabled', !form.enabled)}
              className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${form.enabled ? 'bg-emerald-500' : 'bg-slate-300'}`}
            >
              <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${form.enabled ? 'translate-x-5' : ''}`} />
            </button>
          </label>
        </div>

        <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center gap-2 rounded-b-3xl">
          {report && canEdit && (
            <button
              type="button"
              onClick={sendNow}
              disabled={busy}
              className="h-11 px-4 rounded-xl border border-slate-200 bg-white text-sm font-bold text-slate-700 hover:bg-slate-100 inline-flex items-center gap-2 disabled:opacity-50"
              title="Send this report now to its emails"
            >
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Send now
            </button>
          )}
          <div className="ml-auto flex items-center gap-2">
            <button type="button" onClick={onClose} disabled={busy} className="h-11 px-5 rounded-xl text-sm font-bold text-slate-500 hover:bg-slate-100 disabled:opacity-50">
              {readOnly ? 'Back' : 'Cancel'}
            </button>
            {!readOnly && (
              <button
                type="button"
                onClick={save}
                disabled={busy}
                className="h-11 px-6 rounded-xl bg-[#0a0f1d] text-[#D4AF37] text-sm font-black inline-flex items-center gap-2 shadow-lg hover:shadow-xl disabled:opacity-50"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />} {report ? 'Save' : 'Schedule'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
