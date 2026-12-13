'use client';

// Upload tab: one card per month. Create a card (name it), then upload that month's accounts (Excel).

import { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarDays, Check, FileSpreadsheet, FileUp, Loader2, Plus, Trash2, X } from 'lucide-react';
import TabLoader from '@/app/Components/Loading/TabLoader';
import TabFetchError from '@/app/Components/DataState/TabFetchError';
import NoData from '@/app/Components/DataState/NoDataTab';
import { toast } from '@/app/Components/Notification';
import { saveTrackedAs } from '@/app/Admin/Audit/TrackedDownload';
import { createMonthCard, deleteMonthCard, getMapping, getSectionNames, listMonthCards, renameMonthCard, uploadMonthAccounts } from '../Service/FinancialReportsService';
import MonthAccounts from './MonthAccounts';
import type { MonthCard, UploadRow } from '../Utils/FinancialReportsTypes';

const HEADERS = ['Account Name', 'Amount (AED)', 'Income Statement Line'] as const;
const ALIASES = {
  account: ['accountname', 'account', 'name'],
  amount: ['amountaed', 'amount', 'balance'],
  line: ['incomestatementline', 'line', 'statementline'],
} as const;
const key = (v: unknown) => String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

function plain(v: any): any {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v;
  if (typeof v === 'object') {
    if ('result' in v) return plain(v.result);
    if (Array.isArray(v.richText)) return v.richText.map((p: any) => p.text).join('');
    if ('text' in v) return v.text;
    if ('error' in v) return null;
  }
  return v;
}
const text = (v: any) => {
  const p = plain(v);
  return p instanceof Date ? '' : String(p ?? '').replace(/\s+/g, ' ').trim();
};
function numberOf(v: any): number | null {
  const p = plain(v);
  if (p === null || p === '') return null;
  if (typeof p === 'number') return Number.isFinite(p) ? p : null;
  let s = String(p).replace(/,/g, '').replace(/\s/g, '');
  let neg = false;
  if (/^\(.*\)$/.test(s)) {
    neg = true;
    s = s.slice(1, -1);
  }
  const n = Number(s);
  return Number.isFinite(n) ? (neg ? -n : n) : null;
}

async function downloadTemplate() {
  const names = await getSectionNames();
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Accounts', { views: [{ state: 'frozen', ySplit: 1, showGridLines: false }] });
  ws.columns = HEADERS.map((h, i) => ({ header: h, width: [46, 18, 36][i] }));
  const head = ws.getRow(1);
  head.height = 25;
  head.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF000000' } };
    c.alignment = { vertical: 'middle', horizontal: 'center' };
    c.border = { bottom: { style: 'medium', color: { argb: 'FFC9A84C' } } };
  });
  for (let r = 2; r <= 300; r++) {
    for (let c = 1; c <= 3; c++) ws.getRow(r).getCell(c).alignment = { vertical: 'middle', horizontal: 'center' };
    ws.getRow(r).getCell(2).numFmt = '#,##0.00;-#,##0.00';
    ws.getRow(r).getCell(3).dataValidation = { type: 'list', allowBlank: true, formulae: [`"${names.join(',').replace(/"/g, '')}"`] };
  }
  const buffer = await wb.xlsx.writeBuffer();
  saveTrackedAs(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'Financial_Reports_Accounts_Template.xlsx');
}

/** Download one card's accounts in the same 3-column format the upload reads (so it can be edited and re-uploaded). */
async function downloadCard(card: MonthCard) {
  const data = await getMapping();
  const secName = new Map(data.sections.map((s) => [s.key, s.name]));
  const secIdx = new Map(data.sections.map((s, i) => [s.key, i]));
  const rows = data.accounts
    .filter((a) => a.amounts[card.id] !== undefined)
    .sort((a, b) => (a.line ? secIdx.get(a.line) ?? 999 : -1) - (b.line ? secIdx.get(b.line) ?? 999 : -1) || a.order - b.order || a.account.localeCompare(b.account));
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Accounts', { views: [{ state: 'frozen', ySplit: 1, showGridLines: false }] });
  ws.columns = HEADERS.map((h, i) => ({ header: h, width: [46, 18, 36][i] }));
  const head = ws.getRow(1);
  head.height = 25;
  head.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF000000' } };
    c.alignment = { vertical: 'middle', horizontal: 'center' };
    c.border = { bottom: { style: 'medium', color: { argb: 'FFC9A84C' } } };
  });
  rows.forEach((a) => {
    const r = ws.addRow([a.account, a.amounts[card.id], a.line ? secName.get(a.line) || a.line : '']);
    r.eachCell({ includeEmpty: true }, (c) => (c.alignment = { vertical: 'middle', horizontal: 'center' }));
    r.getCell(2).numFmt = '#,##0.00;-#,##0.00';
  });
  const buffer = await wb.xlsx.writeBuffer();
  const safe = card.name.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'Month';
  saveTrackedAs(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `Financial_Reports_${safe}.xlsx`);
}

async function readFile(file: File): Promise<UploadRow[]> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  for (const ws of wb.worksheets) {
    let headerRow = 0;
    const cols: { account?: number; amount?: number; line?: number } = {};
    for (let r = 1; r <= Math.min(ws.rowCount, 15) && !headerRow; r++) {
      const found: typeof cols = {};
      ws.getRow(r).eachCell((cell, col) => {
        const k = key(plain(cell.value));
        (Object.keys(ALIASES) as (keyof typeof ALIASES)[]).forEach((f) => {
          if (found[f] === undefined && (ALIASES[f] as readonly string[]).includes(k)) found[f] = col;
        });
      });
      if (found.account && found.amount) {
        headerRow = r;
        Object.assign(cols, found);
      }
    }
    if (!headerRow) continue;
    const rows: UploadRow[] = [];
    const bad: number[] = [];
    for (let r = headerRow + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const account = text(row.getCell(cols.account!).value);
      const raw = row.getCell(cols.amount!).value;
      if (!account && (plain(raw) === null || plain(raw) === '')) continue;
      const amount = numberOf(raw);
      if (!account || amount === null) {
        bad.push(r);
        continue;
      }
      rows.push({ account, amount, line: cols.line ? text(row.getCell(cols.line).value) || null : null });
    }
    if (bad.length) throw new Error(`Invalid account or amount in row${bad.length > 1 ? 's' : ''} ${bad.slice(0, 8).join(', ')}${bad.length > 8 ? '…' : ''}`);
    if (!rows.length) throw new Error('The file has no account rows');
    return rows;
  }
  throw new Error(`No sheet with the columns ${HEADERS.slice(0, 2).join(' and ')} was found`);
}

export default function UploadTab({ canEdit, permsReady, reloadKey, onChanged }: { canEdit: boolean; permsReady: boolean; reloadKey: number; onChanged: () => void }) {
  const [cards, setCards] = useState<MonthCard[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);
  const [renaming, setRenaming] = useState<{ id: number; name: string } | null>(null);
  const [confirmDel, setConfirmDel] = useState<number | null>(null);
  const [target, setTarget] = useState<number | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [downloading, setDownloading] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      setCards(await listMonthCards());
      setError(null);
    } catch (e: any) {
      setError(e?.message || 'Could not load the cards');
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  const add = async () => {
    if (!newName.trim()) return;
    setAdding(true);
    try {
      await createMonthCard(newName);
      setNewName('');
      onChanged();
    } catch (e: any) {
      toast.error(e?.message || 'Could not add the card');
    } finally {
      setAdding(false);
    }
  };

  const onDownload = async (c: MonthCard) => {
    setDownloading(c.id);
    try {
      await downloadCard(c);
    } catch (e: any) {
      toast.error(e?.message || 'Download failed');
    } finally {
      setDownloading(null);
    }
  };

  const pickFile = (id: number) => {
    setTarget(id);
    inputRef.current?.click();
  };

  const onFile = async (file: File | undefined) => {
    const id = target;
    if (inputRef.current) inputRef.current.value = '';
    if (!file || id === null) return;
    if (!/\.xlsx$/i.test(file.name)) return toast.error('Please choose an .xlsx file');
    setBusy(id);
    try {
      const rows = await readFile(file);
      const r = await uploadMonthAccounts(id, rows);
      toast.success(`${r.accounts} accounts uploaded${r.added ? ` · ${r.added} new` : ''}${r.unmapped ? ` · ${r.unmapped} not mapped yet` : ''}`);
      onChanged();
    } catch (e: any) {
      toast.error(e?.message || 'Could not upload the file');
    } finally {
      setBusy(null);
    }
  };

  const rename = async () => {
    if (!renaming) return;
    try {
      await renameMonthCard(renaming.id, renaming.name);
      setRenaming(null);
      onChanged();
    } catch (e: any) {
      toast.error(e?.message || 'Could not rename');
    }
  };

  const remove = async (id: number) => {
    setBusy(id);
    try {
      await deleteMonthCard(id);
      setConfirmDel(null);
      onChanged();
    } catch (e: any) {
      toast.error(e?.message || 'Could not delete');
    } finally {
      setBusy(null);
    }
  };

  if (openId !== null && cards?.some((c) => c.id === openId)) return <MonthAccounts monthId={openId} canEdit={canEdit} onBack={() => setOpenId(null)} onChanged={onChanged} />;
  if (error && !cards) return <TabFetchError message={error} onRetry={() => void load()} />;
  if (!cards || !permsReady) return <TabLoader />;

  return (
    <div className="space-y-6">
      <input ref={inputRef} type="file" accept=".xlsx" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl sm:text-4xl font-normal text-black tracking-tighter">Upload</h1>
        <button
          type="button"
          onClick={() => void downloadTemplate()}
          className="h-10 w-10 shrink-0 flex items-center justify-center bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition-all shadow-sm group disabled:opacity-40"
          title="Download Template (Excel)"
          aria-label="Download Template (Excel)"
        >
          <FileSpreadsheet className="h-5 w-5 transition-transform group-hover:scale-110" />
        </button>
      </div>

      {canEdit && (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 flex flex-col sm:flex-row gap-3 sm:items-center">
          <div className="flex items-center gap-2 text-slate-500 text-sm font-semibold shrink-0">
            <Plus className="w-4 h-4" /> New card
          </div>
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void add()}
            placeholder="Month name, e.g. October 2026"
            className="flex-1 px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-[#D4AF37]"
          />
          <button
            type="button"
            onClick={() => void add()}
            disabled={adding || !newName.trim()}
            className="px-5 py-2.5 bg-black text-[#D4AF37] rounded-xl text-sm font-bold disabled:opacity-40 inline-flex items-center justify-center gap-2"
          >
            {adding ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            Add
          </button>
        </div>
      )}

      {cards.length === 0 ? (
        <NoData />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {cards.map((c) => {
            const loading = busy === c.id;
            return (
              <div key={c.id} onClick={() => setOpenId(c.id)} title="Open the accounts" className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 flex flex-col gap-4 cursor-pointer hover:border-[#D4AF37] hover:shadow-md transition-all">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-11 h-11 rounded-2xl bg-[#D4AF37]/10 text-[#B8932F] flex items-center justify-center shrink-0">
                      <CalendarDays className="w-5 h-5" />
                    </span>
                    {renaming?.id === c.id ? (
                      <input
                        autoFocus
                        onClick={(e) => e.stopPropagation()}
                        value={renaming.name}
                        onChange={(e) => setRenaming({ id: c.id, name: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void rename();
                          if (e.key === 'Escape') setRenaming(null);
                        }}
                        className="min-w-0 flex-1 px-3 py-1.5 border border-slate-200 rounded-lg text-sm font-bold focus:outline-none focus:border-[#D4AF37]"
                      />
                    ) : (
                      canEdit ? (
                        <h3
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            setRenaming({ id: c.id, name: c.name });
                          }}
                          title="Double-click to rename"
                          className="text-lg font-black text-slate-900 truncate cursor-text rounded-lg px-1 -mx-1 hover:bg-slate-50"
                        >
                          {c.name}
                        </h3>
                      ) : (
                        <h3 className="text-lg font-black text-slate-900 truncate">{c.name}</h3>
                      )
                    )}
                  </div>
                  {canEdit && (
                    <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                      {renaming?.id === c.id ? (
                        <>
                          <button type="button" onClick={() => void rename()} className="p-2 rounded-lg text-emerald-600 hover:bg-emerald-50" title="Save">
                            <Check className="w-4 h-4" />
                          </button>
                          <button type="button" onClick={() => setRenaming(null)} className="p-2 rounded-lg text-slate-400 hover:bg-slate-50" title="Cancel">
                            <X className="w-4 h-4" />
                          </button>
                        </>
                      ) : confirmDel === c.id ? (
                        <>
                          <button type="button" onClick={() => void remove(c.id)} className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold">
                            Delete
                          </button>
                          <button type="button" onClick={() => setConfirmDel(null)} className="p-2 rounded-lg text-slate-400 hover:bg-slate-50" title="Cancel">
                            <X className="w-4 h-4" />
                          </button>
                        </>
                      ) : (
                        <>
                          <button type="button" onClick={() => setConfirmDel(c.id)} className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50" title="Delete">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3 text-center">
                  <div className="rounded-xl bg-slate-50 py-3">
                    <div className="text-2xl font-black text-slate-900 tabular-nums">{c.accounts}</div>
                    <div className="text-[11px] uppercase tracking-wider text-slate-500 font-bold">Accounts</div>
                  </div>
                  <div className={`rounded-xl py-3 ${c.unmapped ? 'bg-amber-50' : 'bg-slate-50'}`}>
                    <div className={`text-2xl font-black tabular-nums ${c.unmapped ? 'text-amber-600' : 'text-slate-900'}`}>{c.unmapped}</div>
                    <div className="text-[11px] uppercase tracking-wider text-slate-500 font-bold">Not mapped</div>
                  </div>
                </div>

                {(canEdit || c.accounts > 0) && (
                  <div className="flex items-stretch gap-2" onClick={(e) => e.stopPropagation()}>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => pickFile(c.id)}
                        disabled={loading}
                        title={c.accounts ? 'Replace accounts (Excel)' : 'Upload accounts (Excel)'}
                        aria-label={c.accounts ? 'Replace accounts (Excel)' : 'Upload accounts (Excel)'}
                        className="flex-1 inline-flex items-center justify-center gap-2 py-3 rounded-xl border-2 border-dashed border-slate-200 text-slate-600 hover:border-[#D4AF37] hover:bg-amber-50/40 text-sm font-bold transition-all disabled:opacity-50"
                      >
                        {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <FileUp className="w-5 h-5" />}
                      </button>
                    )}
                    {c.accounts > 0 && (
                      <button
                        type="button"
                        onClick={() => onDownload(c)}
                        disabled={downloading === c.id}
                        title="Download this month's data (Excel)"
                        aria-label="Download this month's data (Excel)"
                        className="flex-1 inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-slate-900 text-white hover:bg-slate-800 text-sm font-bold transition-all shadow-sm disabled:opacity-40"
                      >
                        {downloading === c.id ? <Loader2 className="w-5 h-5 animate-spin" /> : <FileSpreadsheet className="w-5 h-5" />}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
