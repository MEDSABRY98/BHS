'use client';

// One switch for every module that reads the debit ledger: All Data or DXB Data (kept in web_DATA_SOURCES).

import { useCallback, useEffect, useState } from 'react';
import { Loader2, Shuffle } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import { bhs_supabas } from '@/app/api/Supabase/secureDb';
import { DATA_SOURCES_TABLE, DEBIT_MODULES, DEBIT_SOURCE_LABELS, isDebitSource, type DebitSource } from '@/app/api/Supabase/debitSource';
import { useDatabaseRights } from '@/app/DataBase/Utils/useDatabaseRights';

const currentUserName = () => {
  try {
    const u = JSON.parse(localStorage.getItem('currentUser') || 'null');
    return String(u?.name || u?.NAME || '').trim();
  } catch {
    return '';
  }
};

export default function DataSourcePage() {
  const rights = useDatabaseRights();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [values, setValues] = useState<Record<string, DebitSource>>({});

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await bhs_supabas.from(DATA_SOURCES_TABLE).select('"MODULE_ID", "SOURCE"');
    if (error) {
      toast.error(`Could not load the data source: ${error.message}`);
    } else {
      const map: Record<string, DebitSource> = {};
      for (const r of (data || []) as any[]) if (isDebitSource(r.SOURCE)) map[String(r.MODULE_ID)] = r.SOURCE;
      setValues(map);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // a module that is not saved yet reads All Data; if the modules differ the state is "mixed"
  const sources = DEBIT_MODULES.map((m) => values[m.id] ?? 'ALL');
  const current: DebitSource | 'MIXED' = sources.every((s) => s === sources[0]) ? sources[0] : 'MIXED';
  const next: DebitSource = current === 'ALL' ? 'DXB' : 'ALL';

  const switchAll = async () => {
    if (!rights.canEdit || saving || loading) return;
    setSaving(true);
    const now = new Date().toISOString();
    const by = currentUserName() || null;
    const { error } = await bhs_supabas
      .from(DATA_SOURCES_TABLE)
      .upsert(DEBIT_MODULES.map((m) => ({ MODULE_ID: m.id, SOURCE: next, UPDATED_AT: now, UPDATED_BY: by })), { onConflict: 'MODULE_ID' });
    if (error) {
      setSaving(false);
      toast.error(`Could not save: ${error.message}`);
      return;
    }
    // read it back: the screen shows what the database really holds
    const back = await bhs_supabas.from(DATA_SOURCES_TABLE).select('"MODULE_ID", "SOURCE"');
    setSaving(false);
    const saved = new Map<string, string>(((back.data || []) as any[]).map((r) => [String(r.MODULE_ID), String(r.SOURCE)]));
    if (back.error || DEBIT_MODULES.some((m) => saved.get(m.id) !== next)) {
      toast.error(back.error ? `Saved, but could not verify it: ${back.error.message}` : 'The database did not keep the change. Please check the web_DATA_SOURCES table.');
      void load();
      return;
    }
    setValues(Object.fromEntries(DEBIT_MODULES.map((m) => [m.id, next])));
    toast.success(`All modules now read ${DEBIT_SOURCE_LABELS[next]}`);
  };

  return (
    <div className="min-h-[calc(100vh-8rem)] lg:min-h-[calc(100vh-6rem)] flex flex-col items-center justify-center gap-8">
      <div className="text-center">
        <div className="text-xs font-black uppercase tracking-widest text-gray-400">Data Source</div>
        <div className="mt-2 text-5xl font-black text-black tracking-tighter">{loading ? '\u00A0' : current === 'MIXED' ? 'Mixed' : DEBIT_SOURCE_LABELS[current]}</div>
      </div>
      <button
        type="button"
        onClick={switchAll}
        disabled={!rights.canEdit || saving || loading}
        className="h-14 px-10 rounded-2xl bg-black text-[#D4AF37] hover:bg-gray-900 font-black text-sm uppercase tracking-widest shadow-xl shadow-black/20 inline-flex items-center gap-3 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Shuffle className="w-5 h-5" />}
        Switch to {DEBIT_SOURCE_LABELS[next]}
      </button>
    </div>
  );
}
