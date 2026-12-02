'use client';

// Petty Cash → Transfer Request popup: type, bank, beneficiary, amount and description. Saves the request
// in the Transfer Requests module with this petty cash's number, so the number shows in the table.
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, Landmark, Loader2, X } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import SearchSelect from '@/app/TransferRequests/Components/SearchSelect';
import CurrencySelect from '@/app/TransferRequests/Components/CurrencySelect';
import { Field, inputClass } from '@/app/TransferRequests/Components/BankModal';
import { loadTransferLookups, saveTransferRequest } from '@/app/TransferRequests/Service/TransferService';
import { TRANSFER_TYPES, amountToWords, formatIban, type TransferBank, type TransferBeneficiary, type TransferType } from '@/app/TransferRequests/Utils/TransferTypes';
import LinkExistingPanel from './LinkExistingPanel';
import { linkExistingRecords } from '../Service/PettyCashService';
import { formatAmount, round2, type PettyCash } from '../Utils/PettyCashTypes';

interface Props {
  petty: PettyCash;
  onClose: () => void;
  onSaved: (nos: string[]) => void;
}

export default function LinkedTransferPopup({ petty, onClose, onSaved }: Props) {
  const [banks, setBanks] = useState<TransferBank[]>([]);
  const [beneficiaries, setBeneficiaries] = useState<TransferBeneficiary[]>([]);
  const [loading, setLoading] = useState(true);
  const [type, setType] = useState<TransferType | null>(null);
  const [bankId, setBankId] = useState<string | null>(null);
  const [beneficiaryId, setBeneficiaryId] = useState<string | null>(null);
  const [amount, setAmount] = useState(String(petty.TOTAL_AMOUNT));
  const [currency, setCurrency] = useState('AED');
  const [reason, setReason] = useState(`تحويل استعاضة العهدة المستديمة للموظف / ${petty.EMPLOYEE_NAME} العهدة رقم : ${petty.ID}`);
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<'new' | 'existing'>('new');

  useEffect(() => {
    let cancelled = false;
    loadTransferLookups()
      .then((d) => {
        if (cancelled) return;
        setBanks(d.banks);
        setBeneficiaries(d.beneficiaries);
        // the employee is picked when a beneficiary has the same name
        const name = petty.EMPLOYEE_NAME.trim().toLowerCase();
        setBeneficiaryId(d.beneficiaries.find((b) => b.IS_ACTIVE && b.NAME.trim().toLowerCase() === name)?.ID || null);
      })
      .catch((e) => {
        if (!cancelled) toast.error(e?.message || 'Could not load the beneficiaries');
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [petty.EMPLOYEE_NAME]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !saving && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, saving]);

  const bankById = useMemo(() => new Map(banks.map((b) => [b.ID, b])), [banks]);
  const beneficiaryOptions = useMemo(
    () =>
      beneficiaries
        .filter((b) => b.IS_ACTIVE)
        .map((b) => ({ id: b.ID, label: b.NAME, sub: [b.BANK_ID ? bankById.get(b.BANK_ID)?.NAME : '', b.IBAN ? formatIban(b.IBAN) : b.ACCOUNT_NO].filter(Boolean).join(' · ') })),
    [beneficiaries, bankById],
  );
  const bankOptions = useMemo(() => banks.filter((b) => b.IS_ACTIVE).map((b) => ({ id: b.ID, label: b.NAME, sub: b.SWIFT_CODE || undefined })), [banks]);
  const amountValue = round2(Number(amount.replace(/,/g, '')) || 0);

  const save = async () => {
    if (!type) return toast.error('Choose the transfer type');
    if (type === 'INTERNAL' && !bankId) return toast.error('Choose the bank');
    if (!beneficiaryId) return toast.error('Choose the beneficiary');
    if (!(amountValue > 0)) return toast.error('Enter the amount');
    if (!reason.trim()) return toast.error('Enter the description');
    setSaving(true);
    try {
      const saved = await saveTransferRequest({
        TRANSFER_TYPE: type,
        BANK_ID: type === 'INTERNAL' ? bankId : null,
        BENEFICIARY_ID: beneficiaryId,
        AMOUNT: amountValue,
        CURRENCY: currency,
        REASON: reason,
      });
      await linkExistingRecords('transfer', petty.ID, [saved.REQUEST_NO]);
      toast.success(`${saved.REQUEST_NO} saved`);
      onSaved([saved.REQUEST_NO]);
    } catch (err: any) {
      toast.error(err?.message || 'Could not save the request');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={() => !saving && onClose()}>
      <div className="w-full max-w-3xl max-h-[94vh] bg-white rounded-3xl shadow-2xl flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200" onClick={(e) => e.stopPropagation()}>
        <div className="bg-[#0a0f1d] px-6 py-4 border-b-2 border-[#D4AF37] flex items-center gap-3">
          <div className="flex-1 min-w-0">
            <p className="text-lg font-black text-[#D4AF37]">Transfer Request</p>
            <p className="text-xs font-semibold text-slate-400 truncate" dir="auto">
              {petty.ID} · {petty.EMPLOYEE_NAME} · AED {formatAmount(petty.TOTAL_AMOUNT)}
            </p>
          </div>
          <button onClick={onClose} disabled={saving} className="w-9 h-9 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 flex items-center justify-center" title="Close">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 pt-4 flex gap-2">
          {(['new', 'existing'] as const).map((m) => (
            <button key={m} type="button" onClick={() => setMode(m)} className={`h-9 px-4 rounded-xl text-xs font-black transition-all ${mode === m ? 'bg-[#0a0f1d] text-[#D4AF37]' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>
              {m === 'new' ? 'Create new' : 'Link existing'}
            </button>
          ))}
        </div>

        {mode === 'existing' ? (
          <LinkExistingPanel kind="transfer" petty={petty} onLinked={onSaved} />
        ) : (
          <>
        <div className="flex-1 overflow-y-auto p-8 space-y-6">
          {loading ? (
            <div className="py-10 flex justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
            </div>
          ) : (
            <>
              <div>
                <span className="block text-[10px] font-black uppercase tracking-[0.18em] text-slate-400 mb-2">
                  Transfer Type<span className="text-red-500 ml-0.5">*</span>
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {TRANSFER_TYPES.map((t) => {
                    const active = type === t.value;
                    return (
                      <button
                        key={t.value}
                        type="button"
                        onClick={() => {
                          setType(t.value);
                          if (t.value !== 'INTERNAL') setBankId(null);
                        }}
                        className={`flex items-center gap-2 px-4 py-4 rounded-2xl border-2 text-left transition-all ${active ? 'border-[#D4AF37] bg-amber-50/60' : 'border-slate-100 hover:border-slate-200'}`}
                      >
                        <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${active ? 'bg-[#0a0f1d] text-[#D4AF37]' : 'bg-slate-100 text-slate-400'}`}>
                          {t.value === 'INTERNAL' ? <Landmark className="w-4 h-4" /> : <ArrowLeftRight className="w-4 h-4" />}
                        </span>
                        <span className={`text-sm font-black leading-tight ${active ? 'text-slate-900' : 'text-slate-600'}`}>{t.short}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {type === 'INTERNAL' && (
                <Field label="Bank" required>
                  <SearchSelect value={bankId} options={bankOptions} onChange={setBankId} placeholder="Choose the bank" />
                </Field>
              )}

              <Field label="Beneficiary" required>
                <SearchSelect value={beneficiaryId} options={beneficiaryOptions} onChange={setBeneficiaryId} placeholder="Search beneficiary name or IBAN" />
              </Field>

              <div className="grid grid-cols-3 gap-3">
                <Field label="Amount" required className="col-span-2">
                  <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" className={`${inputClass} text-lg font-black`} />
                </Field>
                <div>
                  <span className="block text-[10px] font-black uppercase tracking-[0.18em] text-slate-400 mb-1.5">
                    Currency<span className="text-red-500 ml-0.5">*</span>
                  </span>
                  <CurrencySelect value={currency} onChange={setCurrency} />
                </div>
              </div>
              {amountValue > 0 && <p className="text-xs italic text-slate-500 -mt-2">{amountToWords(amountValue, currency)}</p>}

              <Field label="Description" required>
                <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={4} dir="auto" className={`${inputClass} h-auto min-h-[120px] py-3 resize-none leading-7`} />
              </Field>
            </>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-100 flex gap-3">
          <button type="button" onClick={onClose} disabled={saving} className="flex-1 h-11 rounded-xl border border-slate-200 text-sm font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50">
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving || loading}
            className="flex-1 h-11 rounded-xl bg-gradient-to-r from-amber-600 to-yellow-600 text-white text-sm font-black hover:brightness-105 flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />} Save Transfer Request
          </button>
        </div>
          </>
        )}
      </div>
    </div>
  );
}
