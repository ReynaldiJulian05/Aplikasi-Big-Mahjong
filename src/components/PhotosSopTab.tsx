import React, { useRef, useState } from 'react';
import { Camera, Copy, Image as ImageIcon, MessageSquare, Send, Trash2 } from 'lucide-react';
import { SOP_SECTIONS } from '../constants';
import { DailyState, PhotoRecord } from '../types';
import { buildWaText, getShortTimeStr, makeId } from '../utils/operations';

interface PhotosSopTabProps {
  state: DailyState;
  outletName?: string;
  onAddPhotos: (photos: PhotoRecord[]) => void;
  onDeletePhoto: (id: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

function dataUrlToFile(dataUrl: string, filename: string): File {
  const arr = dataUrl.split(',');
  const mime = arr[0].match(/:(.*?);/)?.[1] || 'image/jpeg';
  const bstr = atob(arr[1]);
  let n = bstr.length;
  const u8 = new Uint8Array(n);
  while (n--) u8[n] = bstr.charCodeAt(n);
  return new File([u8], filename, { type: mime });
}

export const PhotosSopTab: React.FC<PhotosSopTabProps> = ({
  state,
  outletName = 'BIG MAHJONG',
  onAddPhotos,
  onDeletePhoto,
  onNotify,
}) => {
  const [category, setCategory] = useState('Buka Toko');
  const camRef = useRef<HTMLInputElement>(null);
  const galRef = useRef<HTMLInputElement>(null);

  const waText = buildWaText(state, outletName);
  const slug = outletName.toUpperCase().replace(/[^A-Z0-9]+/g, '-').slice(0, 20) || 'OUTLET';

  const processFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const added: PhotoRecord[] = [];
    for (const file of Array.from(fileList)) {
      if (!file.type.startsWith('image/')) continue;
      try {
        const dataUrl = await new Promise<string>((res, rej) => {
          const reader = new FileReader();
          reader.onload = () => res(String(reader.result));
          reader.onerror = () => rej(new Error('Gagal membaca file'));
          reader.readAsDataURL(file);
        });
        const img = await new Promise<HTMLImageElement>((res, rej) => {
          const im = new Image();
          im.onload = () => res(im);
          im.onerror = () => rej(new Error('Format gambar tidak didukung'));
          im.src = dataUrl;
        });
        const maxDim = 1024;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        const timeStr = getShortTimeStr();
        const wmH = Math.max(28, Math.round(canvas.height * 0.055));
        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
        ctx.fillRect(0, canvas.height - wmH, canvas.width, wmH);
        ctx.fillStyle = '#FBBF24';
        ctx.font = `bold ${Math.max(12, Math.round(wmH * 0.48))}px Arial, sans-serif`;
        ctx.fillText(
          `${outletName.toUpperCase()} | ${category} | ${state.date} ${timeStr} | ${state.petugas || 'Petugas'}`,
          10,
          canvas.height - Math.round(wmH * 0.3),
        );

        added.push({
          id: makeId('img'),
          data: canvas.toDataURL('image/jpeg', 0.68),
          time: timeStr,
          cat: category,
        });
      } catch {
        onNotify('error', 'Sebagian foto gagal diproses.');
      }
    }
    if (added.length) {
      onAddPhotos(added);
      onNotify('success', `${added.length} foto ditambahkan dengan watermark waktu.`);
    }
  };

  const sharePhoto = async (photo: PhotoRecord, idx: number) => {
    const filename = `${slug}-${photo.cat.replace(/\s+/g, '_')}-${state.date}-${idx + 1}.jpg`;
    const file = dataUrlToFile(photo.data, filename);
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `Foto ${photo.cat} — ${outletName}`,
          text: `Dokumentasi ${photo.cat} (${state.date} ${photo.time})`,
        });
        return;
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
    }
    const a = document.createElement('a');
    a.href = photo.data;
    a.download = filename;
    a.click();
    onNotify('info', `Foto diunduh (${filename}), siap dikirim ke grup WhatsApp.`);
  };

  const shareAll = async () => {
    if (!state.photos.length) return;
    const files = state.photos.map((p, i) =>
      dataUrlToFile(p.data, `BIG-MAHJONG-${i + 1}-${state.date}.jpg`),
    );
    try {
      if (navigator.canShare && navigator.canShare({ files })) {
        await navigator.share({
          files,
          title: `Foto BIG MAHJONG ${state.date}`,
          text: `Dokumentasi harian BIG MAHJONG ${state.date} (${files.length} foto).`,
        });
        return;
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
    }
    state.photos.forEach((p, i) => {
      const a = document.createElement('a');
      a.href = p.data;
      a.download = `BIG-MAHJONG-${i + 1}-${state.date}.jpg`;
      a.click();
    });
    onNotify('info', 'Semua foto diunduh, siap dilampirkan ke grup WhatsApp.');
  };

  const copyWa = async () => {
    try {
      await navigator.clipboard.writeText(waText);
      onNotify('success', 'Teks laporan WhatsApp berhasil disalin!');
    } catch {
      onNotify('error', 'Gagal menyalin otomatis. Pilih teks di kotak lalu salin manual.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Photo Documentation */}
      <section className="bg-white border border-slate-200 rounded-xl p-5" aria-label="Dokumentasi Foto">
        <h2 className="text-base font-bold text-slate-900">Dokumentasi & Kirim Foto</h2>
        <p className="text-xs text-slate-500 mt-0.5 mb-4">
          Foto otomatis diberi watermark waktu, tanggal real-time, kategori sesi, dan nama petugas.
        </p>

        <div className="flex flex-col sm:flex-row sm:items-end gap-3 p-4 bg-slate-50 border border-dashed border-slate-300 rounded-xl">
          <div className="sm:w-64">
            <label htmlFor="photoCat" className="block text-xs font-semibold text-slate-700 mb-1">
              Kategori Foto
            </label>
            <select
              id="photoCat"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
            >
              <option value="Buka Toko">Kondisi Buka Toko</option>
              <option value="Tutup Toko">Kondisi Tutup Toko</option>
              <option value="Absensi">Selfie / Bukti Absensi</option>
              <option value="Kas & EDC">Bukti Settlement EDC / Kas</option>
            </select>
          </div>

          <input
            ref={camRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              void processFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={galRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              void processFiles(e.target.files);
              e.target.value = '';
            }}
          />

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => camRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-red-800 text-white hover:bg-red-900 cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              Ambil Foto Kamera
            </button>
            <button
              type="button"
              onClick={() => galRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <ImageIcon className="w-4 h-4" />
              Pilih Galeri (Banyak)
            </button>
            <button
              type="button"
              disabled={!state.photos.length}
              onClick={shareAll}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-40 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              Kirim Semua
            </button>
          </div>
        </div>

        {state.photos.length === 0 ? (
          <p className="text-xs text-slate-400 mt-4">Belum ada foto dokumentasi dilampirkan hari ini.</p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 mt-4">
            {state.photos.map((p, idx) => (
              <div
                key={p.id}
                className="border border-slate-200 rounded-lg overflow-hidden bg-white"
              >
                <img
                  src={p.data}
                  alt={`Foto ${idx + 1} - ${p.cat}`}
                  className="w-full h-32 object-cover bg-slate-100"
                />
                <div className="p-2.5">
                  <div className="text-xs font-semibold text-slate-800 truncate">{p.cat}</div>
                  <div className="text-[11px] text-slate-500 font-mono tabular-nums">{p.time}</div>
                  <div className="mt-2 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => sharePhoto(p, idx)}
                      className="flex-1 px-2 py-1 text-[11px] font-semibold bg-emerald-700 text-white rounded hover:bg-emerald-800 cursor-pointer"
                    >
                      Kirim
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeletePhoto(p.id)}
                      aria-label={`Hapus foto ${idx + 1}`}
                      className="p-1 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* WhatsApp Report Preview */}
      <section className="bg-white border border-slate-200 rounded-xl p-5" aria-label="Format Laporan WhatsApp">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">Format Laporan WhatsApp</h3>
            <p className="text-xs text-slate-500">Siap disalin dan dikirim langsung ke grup manajemen.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={copyWa}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              Salin Teks WA
            </button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(waText)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Buka WhatsApp
            </a>
          </div>
        </div>
        <textarea
          readOnly
          value={waText}
          aria-label="Pratinjau teks laporan WhatsApp"
          className="w-full h-56 p-3 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-800 resize-y focus:outline-none"
        />
      </section>

      {/* SOP Reference */}
      <section className="bg-white border border-slate-200 rounded-xl p-5" aria-label="Referensi SOP">
        <h3 className="text-base font-bold text-slate-900 mb-3">Referensi SOP Outlet</h3>
        <div className="divide-y divide-slate-200">
          {SOP_SECTIONS.map((sec, idx) => (
            <details key={sec.id} open={idx === 0} className="py-3 group">
              <summary className="text-sm font-semibold text-slate-900 cursor-pointer hover:text-red-800 list-none flex items-center justify-between">
                <span>{sec.title}</span>
                <span className="text-xs text-slate-400 group-open:rotate-180 transition-transform">▾</span>
              </summary>
              <ul className="mt-2 pl-5 list-disc space-y-1 text-xs text-slate-600 leading-relaxed">
                {sec.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
};
