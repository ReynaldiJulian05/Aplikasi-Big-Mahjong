import React from 'react';
import { AlertTriangle, HardDrive, X } from 'lucide-react';
import { StorageStatusInfo } from '../types';
import { formatBytes } from '../utils/storage';

interface StorageBannerProps {
  status: StorageStatusInfo;
  dismissed: boolean;
  onDismiss: () => void;
  onOpenSettings: () => void;
  quotaErrorTriggered?: boolean;
}

export const StorageBanner: React.FC<StorageBannerProps> = ({
  status,
  dismissed,
  onDismiss,
  onOpenSettings,
  quotaErrorTriggered = false,
}) => {
  const effectiveLevel = quotaErrorTriggered ? 'critical' : status.level;
  if (effectiveLevel === 'ok') return null;
  if (effectiveLevel === 'warning' && dismissed) return null;

  const isCritical = effectiveLevel === 'critical';

  return (
    <div
      role="alert"
      className={`border-b px-4 py-2.5 text-xs ${
        isCritical
          ? 'bg-red-700 text-white border-red-800'
          : 'bg-amber-50 text-amber-900 border-amber-200'
      }`}
    >
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {isCritical ? (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          ) : (
            <HardDrive className="w-4 h-4 shrink-0 text-amber-600" />
          )}
          <span className="font-semibold">
            {isCritical
              ? 'Penyimpanan hampir penuh / mencapai batas!'
              : `Kapasitas penyimpanan ${status.source === 'cloud' ? 'cloud' : 'lokal'} mencapai ${status.percent}%.`}
          </span>
          <span className={`font-mono tabular-nums ${isCritical ? 'text-red-100' : 'text-amber-700'}`}>
            {formatBytes(status.usedBytes)} / {formatBytes(status.limitBytes)}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenSettings}
            className={`px-2.5 py-1 rounded-md font-semibold transition cursor-pointer ${
              isCritical
                ? 'bg-white text-red-800 hover:bg-red-50'
                : 'bg-amber-600 text-white hover:bg-amber-700'
            }`}
          >
            Kelola &amp; Backup
          </button>
          {!isCritical && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Tutup peringatan penyimpanan"
              className="p-1 rounded hover:bg-amber-100 text-amber-700 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
