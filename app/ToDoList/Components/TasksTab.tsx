'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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

type Card = { key: string; id: string; date: string; assigneeId: string; assigneeName: string; tasks: TodoTask[] };

type StatusFilter = 'all' | 'done' | 'open';

function dayLabel(date: string, today: string): string {
  if (date === today) return 'Today';
  if (date === addDays(today, 1)) return 'Tomorrow';
  return formatDay(date);
}

export default function TasksTab({ ctx, reloadKey }: { ctx: TodoContext; reloadKey: number }) {
  const { me, permissions } = ctx;
  const admin = permissions.admin;
  const today = uaeToday();
  const [tasks, setTasks] = useState<TodoTask[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  // filters
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [person, setPerson] = useState('');
  const [pdfKey, setPdfKey] = useState<string | null>(null);

  // add row inside a card
  const [newTitle, setNewTitle] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [adding, setAdding] = useState(false);
  // inline edit
  const [editId, setEditId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editNotes, setEditNotes] = useState('');
  // delete the whole card
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);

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

  // filters apply to the tasks; a card is a day (per person for the admin), newest day first
  const filtered = !!(search || from || to || status !== 'all' || person);
  const cards = useMemo<Card[]>(() => {
    const q = search.trim().toLowerCase();
    const map = new Map<string, Card>();
    for (const t of tasks || []) {
      if (from && t.TASK_DATE < from) continue;
      if (to && t.TASK_DATE > to) continue;
      if (status === 'done' && !t.IS_DONE) continue;
      if (status === 'open' && t.IS_DONE) continue;
      if (person && t.ASSIGNEE_ID !== person) continue;
      if (q && !(t.TITLE.toLowerCase().includes(q) || t.NOTES.toLowerCase().includes(q) || t.ASSIGNEE_NAME.toLowerCase().includes(q))) continue;
      const key = admin ? `${t.TASK_DATE}|${t.ASSIGNEE_ID}` : t.TASK_DATE;
      let c = map.get(key);
      if (!c) {
        c = { key, id: dayCardId(t.TASK_DATE, t.ASSIGNEE_ID, admin), date: t.TASK_DATE, assigneeId: t.ASSIGNEE_ID, assigneeName: t.ASSIGNEE_NAME, tasks: [] };
        map.set(key, c);
      }
      c.tasks.push(t);
    }
    const list = Array.from(map.values());
    list.forEach((c) => c.tasks.sort(byTitle));
    return list.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.assigneeName.localeCompare(b.assigneeName)));
  }, [tasks, admin, search, from, to, status, person]);

  // the opened card always shows ALL of its tasks (the filters only choose which cards are listed)
  const open = useMemo<Card | null>(() => {
    if (!openKey || !tasks) return null;
    const list = tasks.filter((t) => (admin ? `${t.TASK_DATE}|${t.ASSIGNEE_ID}` : t.TASK_DATE) === openKey);
    if (!list.length) return null;
    const first = list[0];
    return { key: openKey, id: dayCardId(first.TASK_DATE, first.ASSIGNEE_ID, admin), date: first.TASK_DATE, assigneeId: first.ASSIGNEE_ID, assigneeName: first.ASSIGNEE_NAME, tasks: [...list].sort(byTitle) };
  }, [openKey, tasks, admin]);
  // the card disappeared (its last task was deleted) → back to the list
  useEffect(() => {
    if (openKey && tasks && !open) setOpenKey(null);
  }, [openKey, tasks, open]);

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

  const downloadPdf = async (c: Card) => {
    setPdfKey(c.key);
    try {
      await downloadTodoHistoryPdf({ id: c.id, date: c.date, assigneeName: c.assigneeName, tasks: c.tasks }, admin, today);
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

  const addTask = async () => {
    if (!open || !newTitle.trim() || adding) return;
    setAdding(true);
    try {
      const saved = await addTaskToDay({ TASK_DATE: open.date, ASSIGNEE_ID: open.assigneeId, TITLE: newTitle, NOTES: newNotes });
      setTasks((prev) => [...(prev || []), saved]);
      setNewTitle('');
      setNewNotes('');
      titleRef.current?.focus();
    } catch (e: any) {
      toast.error(e?.message || 'Could not add the task');
    } finally {
      setAdding(false);
    }
  };

  const removeCard = async () => {
    if (!open) return;
    setDeleting(true);
    try {
      await deleteDayTasks(open.date, open.assigneeId);
      setTasks((prev) => (prev || []).filter((x) => !(x.TASK_DATE === open.date && x.ASSIGNEE_ID === open.assigneeId && (admin || x.CREATED_BY === me.ID))));
      toast.success(`${open.id} deleted`);
      setConfirmDelete(false);
    } catch (e: any) {
      toast.error(e?.message || 'Could not delete the card');
    } finally {
      setDeleting(false);
    }
  };

  // loading: the loader alone in the middle of the tab
  if (error && !tasks) return <TabFetchError message={error} onRetry={() => void load()} className="min-h-[60vh]" />;
  if (!tasks) return <TabLoader className="!min-h-[70vh] flex-1" />;

  // ───────────── one card opened ─────────────
  if (open) {
    const done = open.tasks.filter((t) => t.IS_DONE).length;
    const pct = open.tasks.length ? Math.round((done / open.tasks.length) * 100) : 0;
    return (
      <div className="flex-1 flex flex-col gap-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button onClick={() => { setOpenKey(null); setEditId(null); }} className="w-10 h-10 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 flex items-center justify-center shrink-0 cursor-pointer" title="Back to the cards">
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-3xl font-normal text-black tracking-tighter">{open.id}</h1>
              <p className="text-sm font-bold text-slate-400 mt-0.5">
                {open.date === today || open.date === addDays(today, 1) ? `${dayLabel(open.date, today)} · ` : ''}{formatDay(open.date)}
                {admin && open.assigneeName ? ` · ${open.assigneeName}` : ''}
              </p>
            </div>
          </div>
          <button onClick={() => setConfirmDelete(true)} className="self-start sm:self-auto h-10 px-4 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 text-sm font-bold flex items-center gap-2 cursor-pointer">
            <Trash2 className="w-4 h-4" /> Delete card
          </button>
        </div>

        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 mb-2">
            <span>{done} of {open.tasks.length} done</span>
            <span>{pct}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
            <div className="h-full bg-emerald-500 rounded-full transition-all" style={{ width: `${pct}%` }} />
          </div>
        </div>

        <div className="space-y-2">
          {open.tasks.map((t) =>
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
                  <p className={`font-bold truncate ${t.IS_DONE ? 'text-slate-400 line-through' : 'text-slate-900'}`} dir="auto" title={t.TITLE}>{t.TITLE}</p>
                  {t.NOTES && <p className="text-xs font-semibold text-slate-400 truncate" dir="auto">{t.NOTES}</p>}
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

        {/* add a task to this card */}
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-4 flex flex-col lg:flex-row gap-2">
          <input ref={titleRef} value={newTitle} onChange={(e) => setNewTitle(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void addTask(); }} dir="auto" placeholder="Add a task to this card…" className={`${input} flex-1`} />
          <input value={newNotes} onChange={(e) => setNewNotes(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void addTask(); }} dir="auto" placeholder="Notes (optional)" className={`${input} lg:w-72`} />
          <button onClick={() => void addTask()} disabled={!newTitle.trim() || adding} className="h-11 px-5 rounded-xl bg-black text-[#C4A052] text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer">
            {adding ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Add
          </button>
        </div>

        {confirmDelete && (
          <div className="fixed inset-0 z-[600] flex items-center justify-center p-6 animate-in fade-in duration-200">
            <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => !deleting && setConfirmDelete(false)} />
            <div className="bg-white rounded-[2.5rem] p-8 border border-slate-100/60 shadow-2xl relative w-full max-w-sm z-10 animate-in zoom-in-95 duration-200">
              <h4 className="text-xl font-black text-black">Delete this card?</h4>
              <p className="text-sm text-gray-500 font-bold mt-2 leading-relaxed">
                <strong className="text-black">{open.id}</strong> and its {open.tasks.length} task{open.tasks.length === 1 ? '' : 's'} will be deleted. This action cannot be undone.
              </p>
              <div className="flex gap-4 mt-6">
                <button type="button" disabled={deleting} onClick={() => setConfirmDelete(false)} className="flex-1 py-3 bg-gray-50 text-gray-400 hover:bg-gray-100 rounded-2xl font-black text-xs uppercase tracking-widest transition-all cursor-pointer">Cancel</button>
                <button type="button" disabled={deleting} onClick={() => void removeCard()} className="flex-1 py-3 bg-red-500 text-white hover:bg-red-600 rounded-2xl font-black text-xs uppercase tracking-widest shadow-lg shadow-red-500/10 transition-all flex items-center justify-center gap-2 cursor-pointer">
                  {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Delete'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ───────────── the cards ─────────────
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
            const past = c.date < today;
            return (
              <div key={c.key} className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm hover:shadow-md hover:border-slate-300/80 transition-all flex flex-col justify-between gap-5">
                <button onClick={() => { setOpenKey(c.key); setEditId(null); setNewTitle(''); setNewNotes(''); }} className="text-left flex flex-col gap-4 cursor-pointer" title="Open the card">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-black rounded-xl flex items-center justify-center text-[#D4AF37] shadow-sm shrink-0">
                      <CalendarDays className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-bold text-slate-900 tracking-tight">{c.id}</h3>
                      <p className="text-xs font-semibold text-slate-400">{c.date === today || c.date === addDays(today, 1) ? `${dayLabel(c.date, today)} · ` : ''}{formatDay(c.date)}</p>
                    </div>
                  </div>

                  {(() => {
                    const badges = (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold whitespace-nowrap">
                          <CheckCircle2 className="w-3.5 h-3.5" /> {done} Done
                        </span>
                        {notDone > 0 && (
                          <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold whitespace-nowrap ${past ? 'bg-red-50 text-red-600' : 'bg-slate-100 text-slate-600'}`}>
                            {past ? <XCircle className="w-3.5 h-3.5" /> : null} {notDone} {past ? 'Missed' : 'Pending'}
                          </span>
                        )}
                      </div>
                    );
                    // admin: the counts sit next to the user's name; a normal user has no name row, so they stay on their own row
                    return admin && c.assigneeName ? (
                      <div className="flex items-center justify-between gap-2 text-sm text-slate-600">
                        <span className="flex items-center gap-2 min-w-0">
                          <UserRound className="w-4 h-4 text-slate-400 shrink-0" />
                          <span className="font-semibold text-slate-800 truncate" dir="auto">{c.assigneeName}</span>
                        </span>
                        {badges}
                      </div>
                    ) : (
                      badges
                    );
                  })()}
                  <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                </button>

                <button
                  onClick={() => void downloadPdf(c)}
                  disabled={pdfKey === c.key}
                  title={`Download ${c.id}.pdf`}
                  className="w-full py-3 px-2 flex items-center justify-center gap-2 bg-black hover:bg-zinc-800 text-[#D4AF37] font-bold rounded-2xl transition-all active:scale-[0.98] cursor-pointer text-xs shadow-sm disabled:opacity-60 disabled:pointer-events-none"
                >
                  {pdfKey === c.key ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                  PDF
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
