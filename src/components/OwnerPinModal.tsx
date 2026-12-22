import React, { useState } from 'react';
import { KeyRound, Lock, ShieldCheck, X } from 'lucide-react';
import { hashPin } from '../utils/operations';

interface OwnerPinModalProps {
  open: boolean;
  existingPinHash: string | null;
  targetDate: string;
  onClose: () => void;
  onUnlock: (reason: string, newPinHash?: string) => void;
}

export const OwnerPinModal: React.FC<OwnerPinModalProps> = ({
  open,
  existingPinHash,
  targetDate,
  onClose,
  onUnlock,
}) => {
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const isSetupMode = !existingPinHash;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanPin = pin.trim();
    const cleanReason = reason.trim();

    if (cleanPin.length < 4) {
      setError('PIN minimal 4 digit/karakter.');
      return;
    }
    if (cleanReason.length < 5) {
      setError('Isi catatan alasan koreksi minimal 5 karakter untuk audit.');
      return;
    }

    setBusy(true);
    try {
      const hashed = await hashPin(cleanPin);
      if (isSetupMode) {
        if (cleanPin !== confirmPin.trim()) {
          setError('Konfirmasi PIN tidak cocok.');
          setBusy(false);
          return;
        }
        onUnlock(cleanReason, hashed);
      } else {
        if (hashed !== existingPinHash) {
          setError('PIN Owner salah. Coba lagi.');
          setBusy(false);
          return;
        }
        onUnlock(cleanReason);
      }
      setPin('');
      setConfirmPin('');
      setReason('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="owner-pin-title"
    >
      <div className="bg-white rounded-xl border border-slate-200 w-full max-w-md shadow-xl overflow-hidden animate-modal-in">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center text-slate-700">
              {isSetupMode ? <ShieldCheck className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
            </div>
            <div>
              <h3 id="owner-pin-title" className="text-sm font-bold text-slate-900">
                {isSetupMode ? 'Atur PIN Owner & Buka Arsip' : 'Buka Kunci Arsip (Owner)'}
              </h3>
              <p className="text-[11px] text-slate-500">
                Tanggal arsip: <span className="font-mono font-semibold">{targetDate}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal PIN"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {isSetupMode && (
            <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3">
              Belum ada PIN Owner yang diatur. Buat PIN baru (disimpan ter-hash SHA-256 secara lokal) untuk membuka arsip dan melakukan koreksi tercatat.
            </p>
          )}

          <div>
            <label htmlFor="owner-pin-input" className="block text-xs font-semibold text-slate-700 mb-1">
              {isSetupMode ? 'Buat PIN Owner Baru' : 'Masukkan PIN Owner'}
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="owner-pin-input"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="Minimal 4 digit"
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tracking-widest focus:outline-none focus:ring-2 focus:ring-slate-400"
                autoFocus
              />
            </div>
          </div>

          {isSetupMode && (
            <div>
              <label htmlFor="owner-pin-confirm" className="block text-xs font-semibold text-slate-700 mb-1">
                Ulangi PIN Owner
              </label>
              <input
                id="owner-pin-confirm"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value)}
                placeholder="Ketik ulang PIN"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tracking-widest focus:outline-none focus:ring-2 focus:ring-slate-400"
              />
            </div>
          )}

          <div>
            <label htmlFor="owner-audit-reason" className="block text-xs font-semibold text-slate-700 mb-1">
              Catatan Alasan Koreksi (Wajib Audit Log)
            </label>
            <textarea
              id="owner-audit-reason"
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Contoh: Revisi nominal QRIS yang salah input oleh kasir"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-400"
            />
          </div>

          {error && (
            <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer disabled:opacity-60"
              style={{ backgroundColor: 'var(--brand-primary, #991B1B)' }}
            >
              {busy ? 'Memverifikasi...' : isSetupMode ? 'Simpan PIN & Buka' : 'Buka Kunci'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
