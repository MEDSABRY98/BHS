'use client';

// Tasks: a card per month → (admin: a tab per person) → every day of the month with its tasks. Tick, edit, delete and add per day.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CalendarDays, Check, CheckCircle2, Download, Loader2, Pencil, Plus, Search, Trash2, UserRound, X, XCircle } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import NoData from '@/app/Components/DataState/NoDataTab';
import TabLoader from '@/app/Components/Loading/TabLoader';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import { addTaskToDay, deleteDayTasks, deleteTask, listAllTasks, setTaskDone, updateTask } from '../Service/TodoService';
import OptionSelect from './OptionSelect';
import { downloadTodoHistoryPdf } from '../Utils/TodoHistoryPdf';
import { addDays, byTitle, dayCardId, formatDay, uaeToday, type TodoContext, type TodoTask } from '../Utils/TodoTypes';

const input = 'h-11 px-4 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-800 focus:outline-none focus:ring-4 focus:ring-[#C4A052]/15 focus:border-[#C4A052]';

type StatusFilter = 'all' | 'done' | 'open';
type MonthCard = { month: string; id: string; tasks: TodoTask[]; people: number };

function dayLabel(date: string, today: string): string {
  if (date === today) return 'Today';
  if (date === addDays(today, 1)) return 'Tomorrow';
  return formatDay(date);
}
const pad2 = (n: number) => String(n).padStart(2, '0');
const monthTitle = (m: string) => {
  const [y, mo] = m.split('-').map(Number);
  return new Date(Date.UTC(y, mo - 1, 1)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
};
export default function TasksTab({ ctx, reloadKey }: { ctx: TodoContext; reloadKey: number }) {
  const { me, permissions } = ctx;
  const admin = permissions.admin;
  const today = uaeToday();
  const [tasks, setTasks] = useState<TodoTask[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openMonth, setOpenMonth] = useState<string | null>(null);
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [newNotes, setNewNotes] = useState('');
  const [activePerson, setActivePerson] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  // filters (they choose which month cards are listed)
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [person, setPerson] = useState('');
  const [pdfKey, setPdfKey] = useState<string | null>(null);

  // add a task to a day
  const [newTitles, setNewTitles] = useState<Record<string, string>>({});
  const [addingDate, setAddingDate] = useState<string | null>(null);
  // inline edit
  const [editId, setEditId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editNotes, setEditNotes] = useState('');
  // delete all the tasks of a day
  const [confirmDay, setConfirmDay] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setTasks(await listAllTasks());
    } catch (e: any) {
      setError(e?.message || 'Could not load the tasks');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  const filtered = !!(search || from || to || status !== 'all' || person);
  const cards = useMemo<MonthCard[]>(() => {
    const q = search.trim().toLowerCase();
    const map = new Map<string, MonthCard & { ids: Set<string> }>();
    for (const t of tasks || []) {
      if (from && t.TASK_DATE < from) continue;
      if (to && t.TASK_DATE > to) continue;
      if (status === 'done' && !t.IS_DONE) continue;
      if (status === 'open' && t.IS_DONE) continue;
      if (person && t.ASSIGNEE_ID !== person) continue;
      if (q && !(t.TITLE.toLowerCase().includes(q) || t.NOTES.toLowerCase().includes(q) || t.ASSIGNEE_NAME.toLowerCase().includes(q))) continue;
      const month = t.TASK_DATE.slice(0, 7);
      let c = map.get(month);
      if (!c) {
        c = { month, id: `TD-${month.replace('-', '')}`, tasks: [], people: 0, ids: new Set() };
        map.set(month, c);
      }
      c.tasks.push(t);
      c.ids.add(t.ASSIGNEE_ID);
    }
    return Array.from(map.values())
      .map((c) => ({ month: c.month, id: c.id, tasks: c.tasks, people: c.ids.size }))
      .sort((a, b) => (a.month < b.month ? 1 : -1));
  }, [tasks, search, from, to, status, person]);

  // the opened month always shows ALL of its tasks
  const monthTasks = useMemo(() => (openMonth ? (tasks || []).filter((t) => t.TASK_DATE.startsWith(openMonth)) : []), [tasks, openMonth]);
  const people = useMemo(() => {
    const map = new Map<string, string>();
    monthTasks.forEach((t) => map.set(t.ASSIGNEE_ID, t.ASSIGNEE_NAME));
    return Array.from(map, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [monthTasks]);
  const personId = admin ? (people.some((p) => p.id === activePerson) ? activePerson : people[0]?.id || '') : me.ID;
  const personName = people.find((p) => p.id === personId)?.name || '';
  const shown = useMemo(() => monthTasks.filter((t) => t.ASSIGNEE_ID === personId), [monthTasks, personId]);
  // the month disappeared (its last task was deleted) → back to the cards
  useEffect(() => {
    if (openMonth && tasks && !monthTasks.length) setOpenMonth(null);
  }, [openMonth, tasks, monthTasks]);

  const patch = (saved: TodoTask) => setTasks((prev) => (prev || []).map((x) => (x.ID === saved.ID ? saved : x)));

  const toggle = async (t: TodoTask) => {
    setBusyId(t.ID);
    setTasks((prev) => (prev || []).map((x) => (x.ID === t.ID ? { ...x, IS_DONE: !t.IS_DONE } : x)));
    try {
      patch(await setTaskDone(t.ID, !t.IS_DONE));
    } catch (e: any) {
      patch(t);
      toast.error(e?.message || 'Could not save');
    } finally {
      setBusyId(null);
    }
  };

  const downloadPdf = async (date: string, list: TodoTask[]) => {
    setPdfKey(date);
    try {
      await downloadTodoHistoryPdf({ id: dayCardId(date, personId, admin), date, assigneeName: personName, tasks: [...list].sort(byTitle) }, admin, today);
    } catch (e: any) {
      toast.error(e?.message || 'Could not create the PDF');
    } finally {
      setPdfKey(null);
    }
  };

  const canEdit = (t: TodoTask) => admin || t.CREATED_BY === me.ID;

  const remove = async (t: TodoTask) => {
    setBusyId(t.ID);
    try {
      await deleteTask(t.ID);
      setTasks((prev) => (prev || []).filter((x) => x.ID !== t.ID));
      toast.success('Task deleted');
    } catch (e: any) {
      toast.error(e?.message || 'Could not delete');
    } finally {
      setBusyId(null);
    }
  };

  const startEdit = (t: TodoTask) => {
    setEditId(t.ID);
    setEditTitle(t.TITLE);
    setEditNotes(t.NOTES);
  };

  const saveEdit = async () => {
    if (!editId) return;
    setBusyId(editId);
    try {
      patch(await updateTask(editId, { TITLE: editTitle, NOTES: editNotes }));
      setEditId(null);
    } catch (e: any) {
      toast.error(e?.message || 'Could not save');
    } finally {
      setBusyId(null);
    }
  };

  const addTask = async (date: string) => {
    const title = (newTitles[date] || '').trim();
    if (!title || addingDate || !personId) return;
    setAddingDate(date);
    try {
      const saved = await addTaskToDay({ TASK_DATE: date, ASSIGNEE_ID: personId, TITLE: title, NOTES: newNotes });
      setTasks((prev) => [...(prev || []), saved]);
      setNewTitles((p) => ({ ...p, [date]: '' }));
      setNewNotes('');
      setTimeout(() => document.querySelector<HTMLInputElement>(`[data-day="${date}"]`)?.focus(), 30);
    } catch (e: any) {
      toast.error(e?.message || 'Could not add the task');
    } finally {
      setAddingDate(null);
    }
  };

  const removeDay = async () => {
    if (!confirmDay) return;
    setDeleting(true);
    try {
      await deleteDayTasks(confirmDay, personId);
      setTasks((prev) => (prev || []).filter((x) => !(x.TASK_DATE === confirmDay && x.ASSIGNEE_ID === personId && (admin || x.CREATED_BY === me.ID))));
      toast.success('Day deleted');
      setConfirmDay(null);
    } catch (e: any) {
      toast.error(e?.message || 'Could not delete the day');
    } finally {
      setDeleting(false);
    }
  };

  // the day cards of the opened month (only the days that have tasks), for the chosen person
  const dayCards = useMemo(() => {
    const map = new Map<string, TodoTask[]>();
    shown.forEach((t) => map.set(t.TASK_DATE, [...(map.get(t.TASK_DATE) || []), t]));
    return Array.from(map, ([date, list]) => ({ date, tasks: [...list].sort(byTitle) })).sort((a, b) => (a.date < b.date ? 1 : -1));
  }, [shown]);
  const dayTasks = openDay ? dayCards.find((d) => d.date === openDay)?.tasks || [] : [];
  // the day disappeared (its last task was deleted) → back to the month
  useEffect(() => {
    if (openDay && openMonth && tasks && !dayTasks.length) setOpenDay(null);
  }, [openDay, openMonth, tasks, dayTasks]);

  if (error && !tasks) return <TabFetchError message={error} onRetry={() => void load()} className="min-h-[60vh]" />;
  if (!tasks) return <TabLoader className="!min-h-[70vh] flex-1" />;

  const confirmDialog = confirmDay ? (
    <div className="fixed inset-0 z-[600] flex items-center justify-center p-6 animate-in fade-in duration-200">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => !deleting && setConfirmDay(null)} />
      <div className="bg-white rounded-[2.5rem] p-8 border border-slate-100/60 shadow-2xl relative w-full max-w-sm z-10 animate-in zoom-in-95 duration-200">
        <h4 className="text-xl font-black text-black">Delete this card?</h4>
        <p className="text-sm text-gray-500 font-bold mt-2 leading-relaxed">
          <strong className="text-black">{formatDay(confirmDay)}</strong> and its tasks will be deleted. This action cannot be undone.
        </p>
        <div className="flex gap-4 mt-6">
          <button type="button" disabled={deleting} onClick={() => setConfirmDay(null)} className="flex-1 py-3 bg-gray-50 text-gray-400 hover:bg-gray-100 rounded-2xl font-black text-xs uppercase tracking-widest transition-all cursor-pointer">Cancel</button>
          <button type="button" disabled={deleting} onClick={() => void removeDay()} className="flex-1 py-3 bg-red-500 text-white hover:bg-red-600 rounded-2xl font-black text-xs uppercase tracking-widest shadow-lg shadow-red-500/10 transition-all flex items-center justify-center gap-2 cursor-pointer">
            {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Delete'}
          </button>
        </div>
      </div>
    </div>
  ) : null;

  // ───────────── one day opened ─────────────
  if (openMonth && openDay) {
    const done = dayTasks.filter((t) => t.IS_DONE).length;
    const pct = dayTasks.length ? Math.round((done / dayTasks.length) * 100) : 0;
    const title = (newTitles[openDay] || '').trim();
    return (
      <div className="flex-1 flex flex-col gap-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button onClick={() => { setOpenDay(null); setEditId(null); }} className="w-10 h-10 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 flex items-center justify-center shrink-0 cursor-pointer" title={`Back to ${monthTitle(openMonth)}`}>
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-3xl font-normal text-black tracking-tighter">{formatDay(openDay)}</h1>
              {((openDay === today || openDay === addDays(today, 1)) || (admin && personName)) && (
                <p className="text-sm font-bold text-slate-400 mt-0.5">
                  {[openDay === today || openDay === addDays(today, 1) ? dayLabel(openDay, today) : '', admin ? personName : ''].filter(Boolean).join(' · ')}
                </p>
              )}
            </div>
          </div>
          <button onClick={() => setConfirmDay(openDay)} className="self-start sm:self-auto h-10 px-4 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 text-sm font-bold flex items-center gap-2 cursor-pointer">
            <Trash2 className="w-4 h-4" /> Delete card
          </button>
        </div>

        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 mb-2">
            <span>{done} of {dayTasks.length} done</span>
            <span>{pct}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
            <div className="h-full bg-emerald-500 rounded-full transition-all" style={{ width: `${pct}%` }} />
          </div>
        </div>

        <div className="space-y-2">
          {dayTasks.map((t) =>
            editId === t.ID ? (
              <div key={t.ID} className="bg-white rounded-2xl border border-[#C4A052] ring-4 ring-[#C4A052]/10 shadow-sm p-4 space-y-2">
                <input autoFocus value={editTitle} onChange={(e) => setEditTitle(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void saveEdit(); if (e.key === 'Escape') setEditId(null); }} dir="auto" placeholder="Task" className={`${input} w-full`} />
                <input value={editNotes} onChange={(e) => setEditNotes(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void saveEdit(); if (e.key === 'Escape') setEditId(null); }} dir="auto" placeholder="Notes (optional)" className={`${input} w-full`} />
                <div className="flex justify-end gap-2">
                  <button onClick={() => setEditId(null)} className="h-10 px-4 rounded-xl border border-slate-200 text-sm font-bold text-slate-500 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"><X className="w-4 h-4" /> Cancel</button>
                  <button onClick={() => void saveEdit()} disabled={!editTitle.trim() || busyId === t.ID} className="h-10 px-4 rounded-xl bg-black text-[#C4A052] text-sm font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer">
                    {busyId === t.ID ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Save
                  </button>
                </div>
              </div>
            ) : (
              <div key={t.ID} className={`bg-white rounded-2xl border shadow-sm px-4 py-3 flex items-center gap-3 transition-colors ${t.IS_DONE ? 'border-emerald-100 bg-emerald-50/40' : 'border-slate-100'}`}>
                <button
                  type="button"
                  onClick={() => void toggle(t)}
                  disabled={busyId === t.ID}
                  className={`w-7 h-7 rounded-lg border-2 flex items-center justify-center shrink-0 transition-colors cursor-pointer ${t.IS_DONE ? 'bg-emerald-500 border-emerald-500' : 'bg-white border-slate-300 hover:border-[#C4A052]'}`}
                  title={t.IS_DONE ? 'Mark as not done' : 'Mark as done'}
                >
                  {t.IS_DONE && <Check className="w-4 h-4 text-white" strokeWidth={3} />}
                </button>
                <div className="min-w-0 flex-1">
                  <p className={`text-lg font-bold truncate ${t.IS_DONE ? 'text-slate-400 line-through' : 'text-slate-900'}`} dir="auto" title={t.TITLE}>{t.TITLE}</p>
                  {t.NOTES && <p className="text-sm font-semibold text-slate-400 truncate" dir="auto">{t.NOTES}</p>}
                </div>
                {canEdit(t) && (
                  <>
                    <button onClick={() => startEdit(t)} className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-300 hover:text-[#A8861E] hover:bg-amber-50 shrink-0 cursor-pointer" title="Edit"><Pencil className="w-4 h-4" /></button>
                    <button onClick={() => void remove(t)} disabled={busyId === t.ID} className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-300 hover:text-red-600 hover:bg-red-50 shrink-0 cursor-pointer" title="Delete"><Trash2 className="w-4 h-4" /></button>
                  </>
                )}
              </div>
            ),
          )}
        </div>

        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-4 flex flex-col lg:flex-row gap-2">
          <input data-day={openDay} value={newTitles[openDay] || ''} onChange={(e) => setNewTitles((p) => ({ ...p, [openDay]: e.target.value }))} onKeyDown={(e) => { if (e.key === 'Enter') void addTask(openDay); }} dir="auto" placeholder="Add a task to this card…" className={`${input} flex-1`} />
          <input value={newNotes} onChange={(e) => setNewNotes(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void addTask(openDay); }} dir="auto" placeholder="Notes (optional)" className={`${input} lg:w-72`} />
          <button onClick={() => void addTask(openDay)} disabled={!title || addingDate === openDay} className="h-11 px-5 rounded-xl bg-black text-[#C4A052] text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer">
            {addingDate === openDay ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Add
          </button>
        </div>
        {confirmDialog}
      </div>
    );
  }

  // ───────────── one month opened: the day cards ─────────────
  if (openMonth) {
    const done = shown.filter((t) => t.IS_DONE).length;
    const pct = shown.length ? Math.round((done / shown.length) * 100) : 0;
    return (
      <div className="flex-1 flex flex-col gap-6">
        <div className="flex items-center gap-3 min-w-0">
          <button onClick={() => { setOpenMonth(null); setEditId(null); }} className="w-10 h-10 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 flex items-center justify-center shrink-0 cursor-pointer" title="Back to the months">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-3xl font-normal text-black tracking-tighter">{monthTitle(openMonth)}</h1>
            <p className="text-sm font-bold text-slate-400 mt-0.5">TD-{openMonth.replace('-', '')}</p>
          </div>
        </div>

        {admin && people.length > 1 && (
          <div className="flex flex-wrap gap-1 border-b border-slate-200">
            {people.map((p) => {
              const n = monthTasks.filter((t) => t.ASSIGNEE_ID === p.id).length;
              return (
                <button key={p.id} onClick={() => setActivePerson(p.id)} className={`px-4 py-2.5 text-sm font-bold border-b-2 -mb-px transition-all cursor-pointer ${personId === p.id ? 'border-[#C4A052] text-black' : 'border-transparent text-slate-400 hover:text-slate-700'}`} dir="auto">
                  {p.name}<span className="ml-2 text-[10px] bg-slate-100 text-slate-500 rounded-full px-1.5 py-0.5">{n}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 mb-2">
            <span>{done} of {shown.length} done{admin && personName ? ` · ${personName}` : ''}</span>
            <span>{pct}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
            <div className="h-full bg-emerald-500 rounded-full transition-all" style={{ width: `${pct}%` }} />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {dayCards.map((c) => {
            const dDone = c.tasks.filter((t) => t.IS_DONE).length;
            const notDone = c.tasks.length - dDone;
            const dPct = c.tasks.length ? Math.round((dDone / c.tasks.length) * 100) : 0;
            const past = c.date < today;
            return (
              <div key={c.date} className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm hover:shadow-md hover:border-slate-300/80 transition-all flex flex-col justify-between gap-5">
                <button onClick={() => { setOpenDay(c.date); setEditId(null); setNewNotes(''); }} className="text-left flex flex-col gap-4 cursor-pointer" title="Open the card">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-black rounded-xl flex items-center justify-center text-[#D4AF37] shadow-sm shrink-0">
                      <CalendarDays className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-bold text-slate-900 tracking-tight">{formatDay(c.date)}</h3>
                      {(c.date === today || c.date === addDays(today, 1)) && <p className="text-xs font-semibold text-slate-400">{dayLabel(c.date, today)}</p>}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold whitespace-nowrap">
                      <CheckCircle2 className="w-3.5 h-3.5" /> {dDone} Done
                    </span>
                    {notDone > 0 && (
                      <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold whitespace-nowrap ${past ? 'bg-red-50 text-red-600' : 'bg-slate-100 text-slate-600'}`}>
                        {past ? <XCircle className="w-3.5 h-3.5" /> : null} {notDone} {past ? 'Missed' : 'Pending'}
                      </span>
                    )}
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${dPct}%` }} />
                  </div>
                </button>
                <button
                  onClick={() => void downloadPdf(c.date, c.tasks)}
                  disabled={pdfKey === c.date}
                  title="Download as PDF"
                  className="w-full py-3 px-2 flex items-center justify-center gap-2 bg-black hover:bg-zinc-800 text-[#D4AF37] font-bold rounded-2xl transition-all active:scale-[0.98] cursor-pointer text-xs shadow-sm disabled:opacity-60 disabled:pointer-events-none"
                >
                  {pdfKey === c.date ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                  PDF
                </button>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // ───────────── the month cards ─────────────
  const dateInput = 'h-11 px-3 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 focus:outline-none focus:ring-4 focus:ring-[#C4A052]/15 focus:border-[#C4A052]';
  return (
    <div className="flex-1 flex flex-col gap-6">
      <h1 className="text-3xl sm:text-4xl font-normal text-black tracking-tighter">Tasks</h1>

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-3 flex flex-col lg:flex-row gap-3">
        <div className="relative flex-1 lg:min-w-[24rem]">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search task, notes or person…" dir="auto" className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-4 focus:ring-[#C4A052]/15 focus:border-[#C4A052]" />
        </div>
        <div className="flex items-center gap-2">
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={dateInput} title="From date" />
          <span className="text-slate-300">—</span>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={dateInput} title="To date" />
        </div>
        <OptionSelect
          className="lg:w-60 lg:shrink-0"
          value={status}
          onChange={(v) => setStatus(v as StatusFilter)}
          options={[
            { value: 'all', label: 'All' },
            { value: 'done', label: 'Done', dot: 'bg-emerald-500' },
            { value: 'open', label: 'Not done', dot: 'bg-red-500' },
          ]}
        />
        {admin && ctx.users.length > 1 && (
          <OptionSelect
            className="lg:w-60 lg:shrink-0"
            value={person}
            onChange={setPerson}
            searchable={ctx.users.length > 6}
            options={[{ value: '', label: 'Everyone' }, ...ctx.users.map((u) => ({ value: u.ID, label: u.NAME }))]}
          />
        )}
        {filtered && (
          <button onClick={() => { setSearch(''); setFrom(''); setTo(''); setStatus('all'); setPerson(''); }} className="h-11 px-4 rounded-xl border border-slate-200 text-sm font-bold text-slate-500 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer">
            <X className="w-4 h-4" /> Clear
          </button>
        )}
      </div>

      {!cards.length ? (
        <NoData title={tasks.length ? 'NO MATCHING TASKS' : 'NO TASKS'} message={tasks.length ? undefined : 'Use the Add tab to create tasks.'} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {cards.map((c) => {
            const done = c.tasks.filter((t) => t.IS_DONE).length;
            const notDone = c.tasks.length - done;
            const pct = c.tasks.length ? Math.round((done / c.tasks.length) * 100) : 0;
            const missed = c.tasks.filter((t) => !t.IS_DONE && t.TASK_DATE < today).length;
            const pending = notDone - missed;
            return (
              <button
                key={c.month}
                onClick={() => { setOpenMonth(c.month); setOpenDay(null); setActivePerson(person); setEditId(null); }}
                className="text-left bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm hover:shadow-md hover:border-slate-300/80 transition-all flex flex-col gap-4 cursor-pointer"
                title="Open the month"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-black rounded-xl flex items-center justify-center text-[#D4AF37] shadow-sm shrink-0">
                    <CalendarDays className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-bold text-slate-900 tracking-tight">{monthTitle(c.month)}</h3>
                    <p className="text-xs font-semibold text-slate-400">{c.id} · {c.tasks.length} task{c.tasks.length === 1 ? '' : 's'}</p>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 text-sm text-slate-600">
                  {admin ? (
                    <span className="flex items-center gap-2 min-w-0">
                      <UserRound className="w-4 h-4 text-slate-400 shrink-0" />
                      <span className="font-semibold text-slate-800">{c.people} {c.people === 1 ? 'person' : 'people'}</span>
                    </span>
                  ) : <span />}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold whitespace-nowrap">
                      <CheckCircle2 className="w-3.5 h-3.5" /> {done} Done
                    </span>
                    {missed > 0 && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-50 text-red-600 text-xs font-bold whitespace-nowrap">
                        <XCircle className="w-3.5 h-3.5" /> {missed} Missed
                      </span>
                    )}
                    {pending > 0 && <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-xs font-bold whitespace-nowrap">{pending} Pending</span>}
                  </div>
                </div>
                <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                  <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${pct}%` }} />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
