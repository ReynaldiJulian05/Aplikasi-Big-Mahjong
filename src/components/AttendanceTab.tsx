import React, { useState } from 'react';
import { CheckCircle2, FileDown, LogOut, MapPin, Plus, Trash2 } from 'lucide-react';
import { AppSettings, AttendanceRecord, DailyState } from '../types';
import { getShortTimeStr, makeId } from '../utils/operations';
import { generateMorningProofPdfBlob, triggerDownload } from '../utils/exporters';
import { ChecklistCard } from './ChecklistCard';

interface AttendanceTabProps {
  geo: string;
  attendance: AttendanceRecord[];
  settings: AppSettings;
  checksBuka: Record<string, boolean>;
  dailyState?: DailyState;
  onCaptureGeo: () => void;
  onAddAttendance: (record: AttendanceRecord) => void;
  onCheckout: (id: string) => void;
  onDeleteAttendance: (id: string) => void;
  onToggleCheck: (item: string, checked: boolean) => void;
  onAddCheck: (item: string) => void;
  onDeleteCheck: (item: string) => void;
  onResetChecks: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const AttendanceTab: React.FC<AttendanceTabProps> = ({
  geo,
  attendance,
  settings,
  checksBuka,
  dailyState,
  onCaptureGeo,
  onAddAttendance,
  onCheckout,
  onDeleteAttendance,
  onToggleCheck,
  onAddCheck,
  onDeleteCheck,
  onResetChecks,
  onNotify,
}) => {
  const [empName, setEmpName] = useState('');
  const [empRole, setEmpRole] = useState('Staff / Kasir');
  const [empShift, setEmpShift] = useState('Full Shift');
  const [shiftStart, setShiftStart] = useState('10:00');
  const [shiftEnd, setShiftEnd] = useState('18:00');
  const [empStatus, setEmpStatus] = useState<AttendanceRecord['status']>('Hadir');
  const [exportedProofFile, setExportedProofFile] = useState<string | null>(null);

  const handleExportMorningProof = () => {
    if (!dailyState) return;
    try {
      const { blob, filename } = generateMorningProofPdfBlob(dailyState, settings);
      triggerDownload(blob, filename);
      setExportedProofFile(filename);
      onNotify(
        'success',
        `PDF Tahap 1 (${filename}) berhasil diunduh. Simpan file ini untuk digabung saat penutupan.`,
      );
    } catch {
      onNotify('error', 'Gagal membuat PDF Absen Pagi.');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = empName.trim();
    if (!trimmed) {
      onNotify('error', 'Isi nama karyawan terlebih dahulu.');
      return;
    }
    const shiftVal =
      empShift === 'Custom' ? `Custom (${shiftStart} - ${shiftEnd})` : empShift;
    const alreadyCheckedIn = attendance.some(
      (a) => a.name.trim().toLowerCase() === trimmed.toLowerCase(),
    );
    const checkInTime = getShortTimeStr();
    onAddAttendance({
      id: makeId('att'),
      name: trimmed,
      role: empRole,
      shift: shiftVal,
      status: empStatus,
      checkIn: checkInTime,
      checkOut: '-',
    });
    setEmpName('');
    if (alreadyCheckedIn) {
      onNotify(
        'info',
        `${trimmed} sudah tercatat sebelumnya hari ini. Shift kedua ditambahkan (${checkInTime}) — hapus jika tidak sengaja ganda.`,
      );
    } else {
      onNotify('success', `Absen masuk ${trimmed} tercatat pukul ${checkInTime}.`);
    }
  };

  return (
    <div className="space-y-5">
      <section className="bg-white border border-slate-200 rounded-xl p-5" aria-label="Absensi Karyawan">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Absensi Karyawan</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {geo ? `Koordinat GPS: ${geo}` : 'Lokasi GPS belum diambil (opsional sebagai bukti kehadiran di outlet).'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onCaptureGeo}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5 text-red-700" />
              Ambil Lokasi GPS
            </button>
            {dailyState && (
              <button
                type="button"
                onClick={handleExportMorningProof}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                <FileDown className="w-3.5 h-3.5" />
                Export PDF Absen Pagi &amp; Bukti Hadir
              </button>
            )}
          </div>
        </div>

        {exportedProofFile && (
          <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              Bukti Absen Pagi Tahap 1 tersimpan: <strong className="font-mono">{exportedProofFile}</strong>. Unggah kembali file ini di menu Export &amp; Cetak saat penutupan.
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label htmlFor="empName" className="block text-xs font-semibold text-slate-700 mb-1">
                Nama Karyawan
              </label>
              <input
                id="empName"
                value={empName}
                onChange={(e) => setEmpName(e.target.value)}
                placeholder="Contoh: Winda"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-800/20 focus:border-red-800"
              />
            </div>
            <div>
              <label htmlFor="empRole" className="block text-xs font-semibold text-slate-700 mb-1">
                Peran
              </label>
              <select
                id="empRole"
                value={empRole}
                onChange={(e) => setEmpRole(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                <option>Staff / Kasir</option>
                <option>Staff Operasional</option>
                <option>Admin / Supervisor</option>
              </select>
            </div>
            <div>
              <label htmlFor="empShift" className="block text-xs font-semibold text-slate-700 mb-1">
                Waktu Shift
              </label>
              <select
                id="empShift"
                value={empShift}
                onChange={(e) => setEmpShift(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                <option value="Full Shift">Full Shift</option>
                <option value="Shift Pagi / Buka">Shift Pagi / Buka</option>
                <option value="Shift Malam / Tutup">Shift Malam / Tutup</option>
                <option value="Custom">Shift Custom (Atur Jam Sendiri)</option>
              </select>
            </div>
            <div>
              <label htmlFor="empStatus" className="block text-xs font-semibold text-slate-700 mb-1">
                Status
              </label>
              <select
                id="empStatus"
                value={empStatus}
                onChange={(e) => setEmpStatus(e.target.value as AttendanceRecord['status'])}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                <option value="Hadir">Hadir</option>
                <option value="Terlambat">Terlambat</option>
                <option value="Izin">Izin</option>
                <option value="Sakit">Sakit</option>
              </select>
            </div>
          </div>

          {empShift === 'Custom' && (
            <div className="grid grid-cols-2 gap-3 p-3 bg-slate-50 rounded-lg border border-slate-200">
              <div>
                <label htmlFor="shiftStart" className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Dari Jam
                </label>
                <input
                  id="shiftStart"
                  type="time"
                  value={shiftStart}
                  onChange={(e) => setShiftStart(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg font-mono"
                />
              </div>
              <div>
                <label htmlFor="shiftEnd" className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Sampai Jam
                </label>
                <input
                  id="shiftEnd"
                  type="time"
                  value={shiftEnd}
                  onChange={(e) => setShiftEnd(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg font-mono"
                />
              </div>
            </div>
          )}

          <div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-red-800 text-white hover:bg-red-900 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Catat Absen Masuk Sekarang
            </button>
          </div>
        </form>

        <div className="mt-5 overflow-x-auto sheet-scroll border border-slate-200 rounded-lg">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="py-2.5 px-3 text-left font-semibold">Nama</th>
                <th className="py-2.5 px-3 text-left font-semibold">Peran</th>
                <th className="py-2.5 px-3 text-left font-semibold">Shift</th>
                <th className="py-2.5 px-3 text-left font-semibold">Masuk</th>
                <th className="py-2.5 px-3 text-left font-semibold">Pulang</th>
                <th className="py-2.5 px-3 text-left font-semibold">Status</th>
                <th className="py-2.5 px-3 text-right font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {attendance.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    Belum ada data absensi hari ini.
                  </td>
                </tr>
              ) : (
                attendance.map((a) => {
                  const dupCount = attendance.filter(
                    (x) => x.name.trim().toLowerCase() === a.name.trim().toLowerCase(),
                  ).length;
                  return (
                  <tr key={a.id} className="hover:bg-slate-50 animate-row-in">
                    <td className="py-2.5 px-3 font-semibold text-slate-900">
                      <span>{a.name}</span>
                      {dupCount > 1 && (
                        <span className="ml-1.5 text-[10px] font-medium text-amber-700" title="Tercatat lebih dari 1 kali hari ini">
                          ({dupCount}x)
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">{a.role}</td>
                    <td className="py-2.5 px-3 text-slate-600">{a.shift}</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-800">{a.checkIn}</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-800">{a.checkOut}</td>
                    <td className="py-2.5 px-3 font-semibold">
                      <span
                        className={
                          a.status === 'Hadir'
                            ? 'text-emerald-700'
                            : a.status === 'Terlambat'
                              ? 'text-amber-700'
                              : 'text-red-700'
                        }
                      >
                        {a.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onCheckout(a.id)}
                          aria-label={`Catat jam pulang ${a.name}`}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium border border-slate-200 text-slate-700 rounded hover:bg-slate-100 cursor-pointer"
                        >
                          <LogOut className="w-3 h-3" />
                          Pulang
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteAttendance(a.id)}
                          aria-label={`Hapus absensi ${a.name}`}
                          className="p-1 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <ChecklistCard
        mode="Buka"
        title="Checklist Pagi / Buka Toko"
        items={settings.tasks.Buka}
        checkedMap={checksBuka}
        onToggle={onToggleCheck}
        onAdd={onAddCheck}
        onDelete={onDeleteCheck}
        onReset={onResetChecks}
      />
    </div>
  );
};
