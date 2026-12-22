import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5 text-red-800" />
        Install App
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowIOSGuide(true)}
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
        title="Panduan Install ke Layar Utama Android & iPhone"
      >
        <Download className="w-3.5 h-3.5 text-red-800" />
        <span className="hidden sm:inline">{isIOS ? 'Install iPhone' : 'Install HP'}</span>
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Panduan Install ke Layar Utama"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowIOSGuide(false);
          }}
        >
          <div className="animate-modal-in w-full max-w-sm rounded-2xl bg-white border border-slate-200 p-5">
            <div className="flex items-start justify-between gap-2 mb-3">
              <h3 className="text-base font-bold text-slate-900">
                Pasang ke Layar Utama HP
              </h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Tutup panduan install"
                className="p-1 text-slate-400 hover:text-slate-800 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs text-slate-600 leading-relaxed">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="font-bold text-slate-900 mb-1 flex items-center gap-1.5">
                  <Share className="w-3.5 h-3.5 text-red-800" />
                  iPhone / iPad (Safari)
                </div>
                <ol className="list-decimal pl-4 space-y-1">
                  <li>Ketuk tombol <strong>Bagikan (Share)</strong> di bilah bawah Safari.</li>
                  <li>Gulir lalu pilih <strong>Add to Home Screen</strong>.</li>
                  <li>Ketuk <strong>Add</strong> di pojok kanan atas.</li>
                </ol>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="font-bold text-slate-900 mb-1 flex items-center gap-1.5">
                  <Download className="w-3.5 h-3.5 text-red-800" />
                  Android (Chrome / Edge)
                </div>
                <ol className="list-decimal pl-4 space-y-1">
                  <li>Ketuk menu <strong>titik tiga</strong> di kanan atas browser.</li>
                  <li>Pilih <strong>Install app</strong> atau <strong>Tambahkan ke layar utama</strong>.</li>
                  <li>Aplikasi akan berjalan offline layar penuh seperti aplikasi asli.</li>
                </ol>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-4 w-full py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </>
  );
};
