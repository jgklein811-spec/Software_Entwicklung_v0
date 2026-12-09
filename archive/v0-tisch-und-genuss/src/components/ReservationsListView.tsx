import React, { useMemo, useState } from 'react';
import { MapPin, Plus, Search, ShoppingBag, UserCheck, XCircle } from 'lucide-react';
import { MENU_ITEMS } from '../data/seedData';
import { useRestaurant } from '../context/RestaurantContext';
import { ReservationStatus } from '../types/restaurant';
import { formatDateDE, formatEUR, getTodayISO, RESERVATION_STATUS_META } from '../utils/format';

interface ReservationsListViewProps {
  onOpenNewReservation: () => void;
  onOpenPreorderEdit: (reservationId: string, tableId: string) => void;
}

type FilterOption = 'alle' | 'heute_anstehend' | ReservationStatus;

export const ReservationsListView: React.FC<ReservationsListViewProps> = ({
  onOpenNewReservation,
  onOpenPreorderEdit,
}) => {
  const {
    reservations,
    tables,
    checkInReservation,
    cancelReservation,
    jumpToTableOnMap,
  } = useRestaurant();

  const [filter, setFilter] = useState<FilterOption>('alle');
  const [search, setSearch] = useState('');

  const today = getTodayISO();

  const filteredReservations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reservations
      .filter((r) => {
        if (filter === 'heute_anstehend') {
          return r.status === 'anstehend' && r.date === today;
        }
        if (filter !== 'alle' && r.status !== filter) {
          return false;
        }
        if (!q) return true;
        return (
          r.guestName.toLowerCase().includes(q) ||
          r.tableId.toLowerCase().includes(q) ||
          r.notes.toLowerCase().includes(q) ||
          r.phone.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const dtA = `${a.date} ${a.time}`;
        const dtB = `${b.date} ${b.time}`;
        return dtA.localeCompare(dtB);
      });
  }, [filter, reservations, search, today]);

  const filterTabs: Array<{ id: FilterOption; label: string }> = [
    { id: 'alle', label: 'Alle' },
    { id: 'heute_anstehend', label: 'Heute / Anstehend' },
    { id: 'anstehend', label: 'Anstehend' },
    { id: 'eingecheckt', label: 'Eingecheckt' },
    { id: 'abgeschlossen', label: 'Abgeschlossen' },
    { id: 'storniert', label: 'Storniert' },
  ];

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Reservierungsliste</h1>
          <p className="text-xs text-slate-500 mt-1">
            Verwaltung aller Tischbuchungen, Preorders und direkter Check-in zum Tisch.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenNewReservation}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Reservierung anlegen</span>
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {filterTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-80">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Suche nach Gastname, Tisch (z. B. T4)..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
          />
        </div>
      </div>

      {/* Reservations List */}
      {filteredReservations.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl py-14 px-6 text-center">
          <p className="text-sm font-medium text-slate-700">
            Keine passenden Reservierungen gefunden.
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Passen Sie den Filter an oder legen Sie eine neue Reservierung an.
          </p>
          <button
            type="button"
            onClick={onOpenNewReservation}
            className="mt-4 px-4 py-2 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg cursor-pointer"
          >
            Neue Reservierung anlegen
          </button>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-200">
          {filteredReservations.map((res) => {
            const table = tables.find((t) => t.id === res.tableId);
            const statusMeta = RESERVATION_STATUS_META[res.status];
            const preorderCount = res.preorderItems.reduce((s, p) => s + p.quantity, 0);
            const preorderSum = res.preorderItems.reduce((sum, p) => {
              const menu = MENU_ITEMS.find((m) => m.id === p.menuItemId);
              return sum + (menu ? menu.price * p.quantity : 0);
            }, 0);

            return (
              <div
                key={res.id}
                className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
              >
                {/* Left Info */}
                <div className="flex flex-col sm:flex-row sm:items-start gap-4 min-w-0 flex-1">
                  <div className="sm:w-32 shrink-0">
                    <p className="text-sm font-mono font-semibold text-slate-900 tabular-nums">
                      {res.time} Uhr
                    </p>
                    <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                      {res.date === today ? 'Heute' : formatDateDE(res.date)}
                    </p>
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="text-base font-semibold text-slate-900">{res.guestName}</h3>
                      <span
                        className={`text-xs font-medium px-2 py-0.5 rounded-md ${statusMeta.bgClass} ${statusMeta.textClass}`}
                      >
                        {statusMeta.label}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600">
                      <span className="font-mono font-semibold text-slate-800">
                        Tisch {res.tableId}
                      </span>
                      {table && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{table.zone}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{res.partySize} Personen</span>
                      <span aria-hidden="true">·</span>
                      <span>{res.phone}</span>
                    </div>

                    {res.notes && (
                      <p className="text-xs text-slate-700 pt-0.5">Notiz: {res.notes}</p>
                    )}

                    {/* Preorder Tag / Breakdown */}
                    {preorderCount > 0 && (
                      <div className="pt-1.5 flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-medium text-amber-900 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
                          {res.status === 'anstehend'
                            ? `Preorder (Vorgemerkt): ${preorderCount} Artikel · ${formatEUR(preorderSum)}`
                            : `Preorder übernommen: ${preorderCount} Artikel · ${formatEUR(preorderSum)}`}
                        </span>
                        <span className="text-slate-500 truncate max-w-md">
                          {res.preorderItems
                            .map((p) => {
                              const m = MENU_ITEMS.find((item) => item.id === p.menuItemId);
                              return m ? `${p.quantity}× ${m.name}` : null;
                            })
                            .filter(Boolean)
                            .join(', ')}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => jumpToTableOnMap(res.tableId)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>Zum Tisch auf Karte</span>
                  </button>

                  {res.status === 'anstehend' && (
                    <>
                      <button
                        type="button"
                        onClick={() => onOpenPreorderEdit(res.id, res.tableId)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        <span>Preorder</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => checkInReservation(res.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>Einchecken</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => cancelReservation(res.id)}
                        aria-label="Reservierung stornieren"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Stornieren</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
