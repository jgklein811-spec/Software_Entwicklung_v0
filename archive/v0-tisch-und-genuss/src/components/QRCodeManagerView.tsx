import React, { useState } from 'react';
import { Copy, ExternalLink, Printer, QrCode, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useRestaurant } from '../context/RestaurantContext';
import { RestaurantTable } from '../types/restaurant';
import { TABLE_STATUS_META } from '../utils/format';

export const QRCodeManagerView: React.FC = () => {
  const { tables, openGuestModeForTable, addToast } = useRestaurant();
  const [previewTable, setPreviewTable] = useState<RestaurantTable | null>(null);
  const [zoneFilter, setZoneFilter] = useState<'Alle' | 'Innenbereich' | 'Terrasse'>('Alle');

  const getTableUrl = (tableId: string) => {
    const base = typeof window !== 'undefined' ? window.location.origin : 'https://tisch-genuss.de';
    return `${base}/?mode=guest&table=${tableId}`;
  };

  const handleCopyLink = async (tableId: string) => {
    const url = getTableUrl(tableId);
    try {
      await navigator.clipboard.writeText(url);
      addToast(`Tisch-Link kopiert (${tableId})`, url, 'info');
    } catch {
      addToast(`Tisch-Link (${tableId})`, url, 'info');
    }
  };

  const visibleTables = tables.filter(
    (t) => zoneFilter === 'Alle' || t.zone === zoneFilter
  );

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Tisch-QR-Codes verwalten
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Jeder Tisch besitzt einen eigenen QR-Code zur direkten Selbstbestellung am Platz.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start sm:self-auto">
          {(['Alle', 'Innenbereich', 'Terrasse'] as const).map((zone) => (
            <button
              key={zone}
              type="button"
              onClick={() => setZoneFilter(zone)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                zoneFilter === zone
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {zone === 'Alle' ? 'Alle Tische' : zone}
            </button>
          ))}
        </div>
      </div>

      {/* QR Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
        {visibleTables.map((table) => {
          const tableUrl = getTableUrl(table.id);
          const statusMeta = TABLE_STATUS_META[table.status];

          return (
            <div
              key={table.id}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 font-display">
                    Tisch {table.label}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {table.zone} · {table.seats} Plätze
                  </p>
                </div>
                <span className={`text-xs font-medium ${statusMeta.textClass} px-2 py-0.5 rounded-md border ${statusMeta.borderClass} ${statusMeta.surfaceClass}`}>
                  {statusMeta.shortLabel}
                </span>
              </div>

              <div className="py-4 bg-slate-50 border border-slate-100 rounded-lg flex flex-col items-center justify-center gap-2">
                <div className="p-2.5 bg-white border border-slate-200 rounded-lg">
                  <QRCodeSVG
                    value={tableUrl}
                    size={132}
                    level="M"
                    fgColor="#0F172A"
                    bgColor="#FFFFFF"
                  />
                </div>
                <span className="text-[11px] font-mono text-slate-500">
                  ?mode=guest&amp;table={table.id}
                </span>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => openGuestModeForTable(table.id)}
                  className="w-full px-3 py-2 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>QR-Scan simulieren</span>
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopyLink(table.id)}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Link</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTable(table)}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Aufsteller</span>
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Tabletop Card Preview Modal */}
      {previewTable && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="qr-preview-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <span id="qr-preview-title" className="text-sm font-semibold text-slate-900">
                Tischaufsteller · {previewTable.label}
              </span>
              <button
                type="button"
                onClick={() => setPreviewTable(null)}
                aria-label="Vorschau schließen"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 bg-slate-50">
              <div className="bg-white border border-slate-200 rounded-xl p-6 text-center shadow-xs space-y-4">
                <div>
                  <p className="font-display font-bold text-lg text-slate-900">
                    Tisch &amp; Genuss
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Speisekarte &amp; Direktbestellung
                  </p>
                </div>

                <div className="inline-block p-3 bg-white border border-slate-200 rounded-xl">
                  <QRCodeSVG
                    value={getTableUrl(previewTable.id)}
                    size={180}
                    level="M"
                    fgColor="#0F172A"
                    bgColor="#FFFFFF"
                  />
                </div>

                <div>
                  <p className="text-2xl font-bold font-display text-emerald-900">
                    Tisch {previewTable.label}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {previewTable.zone} · Einfach mit der Kamera scannen
                  </p>
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  addToast(
                    'Druckauftrag erstellt',
                    `Tischaufsteller für ${previewTable.label} vorbereitet.`,
                    'info'
                  );
                }}
                className="flex-1 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Drucken</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = previewTable.id;
                  setPreviewTable(null);
                  openGuestModeForTable(id);
                }}
                className="flex-1 px-3 py-2 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>Jetzt testen</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
