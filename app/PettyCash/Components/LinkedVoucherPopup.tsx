'use client';

// Petty Cash → Payment Voucher (Cash Out) popup: paid to, amount, method and description. Saves the voucher in the
// Vouchers module with this petty cash's number, so the number shows in the table.
import { useEffect, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { toast } from '@/app/Components/Notification';
import { Field, inputClass } from '@/app/TransferRequests/Components/BankModal';
import { saveVoucher } from '@/app/Vouchers/Service/cash_voucher_service';
import { PAYMENT_METHODS, amountToWords } from '@/app/Vouchers/Utils/voucherTypes';
import LinkExistingPanel from './LinkExistingPanel';
import { linkExistingRecords } from '../Service/PettyCashService';
import { formatAmount, round2, uaeToday, type PettyCash } from '../Utils/PettyCashTypes';

interface Props {
  petty: PettyCash;
  onClose: () => void;
  onSaved: (nos: string[]) => void;
}

export default function LinkedVoucherPopup({ petty, onClose, onSaved }: Props) {
  const [party, setParty] = useState(petty.EMPLOYEE_NAME);
  const [amount, setAmount] = useState(String(petty.TOTAL_AMOUNT));
  const [method, setMethod] = useState<string>('Cash');
  const [reference, setReference] = useState('');
  const [description, setDescription] = useState(`استلام تحويل استعاضة العهدة المستديمة للموظف / ${petty.EMPLOYEE_NAME} تحويل رقم : ${(petty.TRANSFER_REQUESTS || []).join(' - ')}`.trimEnd());
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<'new' | 'existing'>('new');
  const amountValue = round2(Number(amount.replace(/,/g, '')) || 0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !saving && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, saving]);

  const save = async () => {
    if (!party.trim()) return toast.error('Paid To is required');
    if (!(amountValue > 0)) return toast.error('Enter the amount');
    setSaving(true);
    try {
      const saved = await saveVoucher({
        TYPE: 'OUT',
        DATE: uaeToday(),
        PARTY: party,
        VIA: null,
        AMOUNT: amountValue,
        PAYMENT_METHOD: method,
        REFERENCE: method === 'Cash' ? null : reference || null,
        DESCRIPTION: description || null,
        LINES: [],
      });
      await linkExistingRecords('voucher', petty.ID, [saved.ID]);
      toast.success(`${saved.ID} saved`);
      onSaved([saved.ID]);
    } catch (err: any) {
      toast.error(err?.message || 'Could not save the voucher');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={() => !saving && onClose()}>
      <div className="w-full max-w-xl max-h-[92vh] bg-white rounded-3xl shadow-2xl flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200" onClick={(e) => e.stopPropagation()}>
        <div className="bg-[#0a0f1d] px-6 py-4 border-b-2 border-[#D4AF37] flex items-center gap-3">
          <div className="flex-1 min-w-0">
            <p className="text-lg font-black text-[#D4AF37]">Payment Voucher</p>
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
          <LinkExistingPanel kind="voucher" petty={petty} onLinked={onSaved} />
        ) : (
          <>
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          <Field label="Paid To" required>
            <input value={party} onChange={(e) => setParty(e.target.value)} dir="auto" className={inputClass} />
          </Field>

          <div className="grid grid-cols-3 gap-3">
            <Field label="Amount (AED)" required className="col-span-2">
              <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" className={`${inputClass} text-lg font-black`} />
            </Field>
            <Field label="Method">
              <select value={method} onChange={(e) => setMethod(e.target.value)} className={inputClass}>
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {amountValue > 0 && <p className="text-xs italic text-slate-500 -mt-2">{amountToWords(amountValue)}</p>}

          {method !== 'Cash' && (
            <Field label={method === 'Cheque' ? 'Cheque No.' : 'Transfer Reference'}>
              <input value={reference} onChange={(e) => setReference(e.target.value)} className={inputClass} />
            </Field>
          )}

          <Field label="Description">
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} dir="auto" className={`${inputClass} h-auto min-h-[84px] py-3 resize-none leading-7`} />
          </Field>
        </div>

        <div className="px-6 py-4 border-t border-slate-100 flex gap-3">
          <button type="button" onClick={onClose} disabled={saving} className="flex-1 h-11 rounded-xl border border-slate-200 text-sm font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50">
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving}
            className="flex-1 h-11 rounded-xl bg-gradient-to-r from-amber-600 to-yellow-600 text-white text-sm font-black hover:brightness-105 flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />} Save Voucher
          </button>
        </div>
          </>
        )}
      </div>
    </div>
  );
}
