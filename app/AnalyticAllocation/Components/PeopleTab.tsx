'use client';

import { useMemo, useState } from 'react';
import { GitMerge, Loader2, Pencil, Plus, Search, StickyNote, Trash2 } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import NoData from '@/app/Components/DataState/NoDataTab';
import Modal from './Modal';
import SplitEditor from './SplitEditor';
import ConfirmDialog from '@/app/Components/Dialog/ConfirmDialog';
import MergeDialog from './MergeDialog';
import { deleteAnalyticPerson, mergeAnalyticPeople, saveAnalyticPerson } from '../Service/AnalyticService';
import { byName, formatPct, isFull, resolvePcts, type AnalyticPerson, type SplitItem } from '../Utils/AnalyticTypes';
import { useModuleRights } from '@/app/Components/Auth/useModuleRights';

interface PeopleTabProps {
  people: AnalyticPerson[];
  accountNames: string[]; // active
  projectNames: string[]; // active
  onChange: (next: AnalyticPerson[]) => void;
  onMerged?: () => void; // two people became one: reload everything (archive...)
}

type Draft = { ID?: string; NAME: string; NOTES: string; ACCOUNTS: SplitItem[]; IS_ACTIVE: boolean };
const EMPTY: Draft = { NAME: '', NOTES: '', ACCOUNTS: [], IS_ACTIVE: true };

export default function PeopleTab({ people, accountNames, projectNames, onChange, onMerged }: PeopleTabProps) {
  const rights = useModuleRights('analytic-allocation');
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AnalyticPerson | null>(null);
  const [mergeTarget, setMergeTarget] = useState<AnalyticPerson | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [noteOf, setNoteOf] = useState<AnalyticPerson | null>(null);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return people.filter((p) => !q || p.NAME.toLowerCase().includes(q) || p.NOTES.toLowerCase().includes(q) || p.ACCOUNTS.some((a) => a.ACCOUNT.toLowerCase().includes(q) || (a.PROJECT || '').toLowerCase().includes(q)));
  }, [people, search]);

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      const saved = await saveAnalyticPerson(draft);
      onChange([...people.filter((p) => p.ID !== saved.ID), saved].sort((a, b) => byName(a.NAME, b.NAME)));
      toast.success(`${saved.NAME} saved`);
      setDraft(null);
    } catch (e: any) {
      toast.error(e?.message || 'Could not save');
    } finally {
      setSaving(false);
    }
  };

  const put = (p: AnalyticPerson) => onChange([...people.filter((x) => x.ID !== p.ID), p].sort((a, b) => byName(a.NAME, b.NAME)));

  const toggleActive = async (p: AnalyticPerson) => {
    setBusyId(p.ID);
    try {
      put(await saveAnalyticPerson({ ID: p.ID, NAME: p.NAME, NOTES: p.NOTES, ACCOUNTS: p.ACCOUNTS, IS_ACTIVE: !p.IS_ACTIVE }));
    } catch (e: any) {
      toast.error(e?.message || 'Could not save');
    } finally {
      setBusyId(null);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setBusyId(target.ID);
    setSaving(true);
    try {
      await deleteAnalyticPerson(target.ID);
      onChange(people.filter((p) => p.ID !== target.ID));
      toast.success(`${target.NAME} deleted`);
      setDeleteTarget(null);
      if (draft?.ID === target.ID) setDraft(null);
    } catch (e: any) {
      toast.error(e?.message || 'Could not delete');
    } finally {
      setBusyId(null);
      setSaving(false);
    }
  };

  const merge = async (targetId: string) => {
    if (!mergeTarget) return;
    const source = mergeTarget;
    setBusyId(source.ID);
    try {
      await mergeAnalyticPeople(source.ID, targetId);
      onChange(people.filter((p) => p.ID !== source.ID));
      onMerged?.();
      toast.success(`${source.NAME} merged`);
      setMergeTarget(null);
    } catch (e: any) {
      toast.error(e?.message || 'Could not merge');
    } finally {
      setBusyId(null);
    }
  };

  const open = (p: AnalyticPerson) => setDraft({ ID: p.ID, NAME: p.NAME, NOTES: p.NOTES, ACCOUNTS: p.ACCOUNTS, IS_ACTIVE: p.IS_ACTIVE });

  const draftTotal = draft ? resolvePcts(draft.ACCOUNTS).total : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-3xl sm:text-4xl font-normal text-black tracking-tighter">People</h1>
        <div className="self-start sm:self-auto flex items-center gap-2">
          <span className="px-3.5 py-2 rounded-xl bg-white border border-slate-100 shadow-sm text-sm font-bold text-slate-700">
            {people.filter((p) => p.IS_ACTIVE).length} active · {people.length} total
          </span>
          <button onClick={() => setDraft({ ...EMPTY })} className="h-11 px-4 rounded-xl bg-black text-[#C4A052] text-sm font-bold flex items-center gap-1.5 shadow-sm">
            <Plus className="w-4 h-4" /> Add
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-3">
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, notes or account…" dir="auto" className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-4 focus:ring-[#C4A052]/15 focus:border-[#C4A052]" />
        </div>
      </div>

      <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-black text-[11px] font-black uppercase tracking-[0.15em] text-white text-center border-b-2 border-[#C4A052]">
                <th className="py-4 px-3">Name</th>
                <th className="py-4 px-3">Notes</th>
                <th className="py-4 px-3">Accounts</th>
                <th className="py-4 px-3">Split</th>
                <th className="py-4 px-3">Status</th>
                <th className="py-4 px-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {rows.map((p) => {
                const { total } = resolvePcts(p.ACCOUNTS);
                const ok = p.ACCOUNTS.length > 0 && isFull(total);
                return (
                  <tr key={p.ID} className={`text-center hover:bg-slate-50/70 ${p.IS_ACTIVE ? '' : 'opacity-60'}`}>
                    <td className="py-3 px-3 font-bold text-slate-800">
                      <button onClick={() => open(p)} className="hover:text-[#C4A052]" dir="auto" title="Open">
                        {p.NAME}
                      </button>
                    </td>
                    <td className="py-3 px-3 text-slate-500 font-semibold">
                      {p.NOTES.trim() ? (
                        <button onClick={() => setNoteOf(p)} className="w-9 h-9 mx-auto flex items-center justify-center rounded-lg text-[#C4A052] bg-[#C4A052]/10 hover:bg-[#C4A052]/20" title="Show note" aria-label={`Show the note of ${p.NAME}`}>
                          <StickyNote className="w-4 h-4" />
                        </button>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-3 px-3 text-slate-500 font-semibold">{p.ACCOUNTS.length}</td>
                    <td className="py-3 px-3">
                      <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${!p.ACCOUNTS.length ? 'bg-slate-100 text-slate-500' : ok ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'}`}>
                        {!p.ACCOUNTS.length ? 'No accounts' : ok ? '100% ✓' : formatPct(total)}
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      <button
                        onClick={() => void toggleActive(p)}
                        disabled={busyId === p.ID}
                        className={`px-3 py-1 rounded-full text-xs font-bold ${p.IS_ACTIVE ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}
                        title="Click to change"
                      >
                        {p.IS_ACTIVE ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex items-center justify-center gap-1">
                        {busyId === p.ID ? (
                          <Loader2 className="w-4 h-4 animate-spin text-slate-400" />
                        ) : (
                          <>
                            {rights.canEdit && (
                              <button onClick={() => open(p)} className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-black hover:bg-slate-100" title="Edit">
                                <Pencil className="w-4 h-4" />
                              </button>
                            )}
                            {rights.canDelete && (
                              <button onClick={() => setMergeTarget(p)} disabled={people.length < 2} className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-[#C4A052] hover:bg-slate-100 disabled:opacity-30" title="Merge into another">
                                <GitMerge className="w-4 h-4" />
                              </button>
                            )}
                            {rights.canDelete && (
                              <button onClick={() => setDeleteTarget(p)} className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50" title="Delete">
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!rows.length && <NoData isTable colSpan={6} title={people.length ? 'NO MATCHING PEOPLE' : 'NO PEOPLE YET'} message={people.length ? undefined : 'Add the first person with the Add button'} />}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={!!draft}
        title={draft?.ID ? draft.NAME || 'Person' : 'New Person'}
        subtitle="Default analytic accounts used when this person is chosen in an allocation"
        onClose={() => !saving && setDraft(null)}
        footer={
          draft && (
            <>
              {draft.ID && rights.canDelete && (
                <button onClick={() => setDeleteTarget(people.find((p) => p.ID === draft.ID) || null)} disabled={saving} className="mr-auto h-11 px-4 rounded-xl text-red-600 hover:bg-red-50 text-sm font-bold flex items-center gap-1.5">
                  <Trash2 className="w-4 h-4" /> Delete
                </button>
              )}
              <button onClick={() => setDraft(null)} disabled={saving} className="h-11 px-5 rounded-xl border border-slate-200 text-sm font-bold text-slate-600 hover:bg-slate-50">
                Cancel
              </button>
              <button
                onClick={() => void save()}
                disabled={saving || !draft.NAME.trim() || (draft.ACCOUNTS.length > 0 && !isFull(draftTotal))}
                className="h-11 px-6 rounded-xl bg-black text-[#C4A052] text-sm font-bold flex items-center gap-2 disabled:opacity-40"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />} Save
              </button>
            </>
          )
        }
      >
        {draft && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-3">
              <label className="space-y-1">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">Name</span>
                <input value={draft.NAME} onChange={(e) => setDraft({ ...draft, NAME: e.target.value })} dir="auto" className="w-full h-11 px-4 rounded-xl border border-slate-200 text-sm font-semibold focus:outline-none focus:ring-4 focus:ring-[#C4A052]/15 focus:border-[#C4A052]" />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">Notes</span>
                <input value={draft.NOTES} onChange={(e) => setDraft({ ...draft, NOTES: e.target.value })} dir="auto" placeholder="Job, vehicle, mobile…" className="w-full h-11 px-4 rounded-xl border border-slate-200 text-sm font-semibold focus:outline-none focus:ring-4 focus:ring-[#C4A052]/15 focus:border-[#C4A052]" />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">Status</span>
                <button type="button" onClick={() => setDraft({ ...draft, IS_ACTIVE: !draft.IS_ACTIVE })} className={`w-full h-11 px-4 rounded-xl text-sm font-bold ${draft.IS_ACTIVE ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                  {draft.IS_ACTIVE ? 'Active' : 'Inactive'}
                </button>
              </label>
            </div>
            <SplitEditor accounts={accountNames} projects={projectNames} value={draft.ACCOUNTS} onChange={(ACCOUNTS) => setDraft({ ...draft, ACCOUNTS })} />
          </div>
        )}
      </Modal>

      <Modal open={!!noteOf} title={noteOf?.NAME || ''} subtitle="Notes" onClose={() => setNoteOf(null)} width="max-w-md">
        <p className="text-base font-semibold text-slate-700 text-center whitespace-pre-wrap break-words" dir="auto">{noteOf?.NOTES}</p>
      </Modal>

      <MergeDialog
        open={!!mergeTarget}
        kind="person"
        sourceName={mergeTarget?.NAME || ''}
        options={people.filter((x) => x.ID !== mergeTarget?.ID).map((x) => ({ id: x.ID, name: x.NAME }))}
        busy={!!mergeTarget && busyId === mergeTarget.ID}
        onConfirm={(id) => void merge(id)}
        onCancel={() => setMergeTarget(null)}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        title={`Delete ${deleteTarget?.NAME || ''}?`}
        message="Saved allocations keep their copy of this person. This can't be undone."
        busy={!!deleteTarget && busyId === deleteTarget.ID}
        onConfirm={() => void remove()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
