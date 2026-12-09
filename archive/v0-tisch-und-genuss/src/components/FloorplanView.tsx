import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  CreditCard,
  Plus,
  QrCode,
  RotateCcw,
  ShoppingBag,
  Trash2,
  UserCheck,
  Users,
  Utensils,
} from 'lucide-react';
import { MENU_ITEMS } from '../data/seedData';
import { useRestaurant } from '../context/RestaurantContext';
import { RestaurantTable, TableZone } from '../types/restaurant';
import { formatDateDE, formatEUR, formatTime, TABLE_STATUS_META } from '../utils/format';

interface FloorplanViewProps {
  onOpenNewReservation: (tableId?: string) => void;
  onOpenWaiterOrder: (tableId: string) => void;
  onOpenPreorderEdit: (reservationId: string, tableId: string) => void;
  onOpenCheckout: (tableId: string) => void;
}

export const FloorplanView: React.FC<FloorplanViewProps> = ({
  onOpenNewReservation,
  onOpenWaiterOrder,
  onOpenPreorderEdit,
  onOpenCheckout,
}) => {
  const {
    tables,
    selectedTableId,
    selectTable,
    getTableOrder,
    getTableOpenTotal,
    getActiveReservationForTable,
    checkInReservation,
    seatWalkIn,
    updateOrderItemStatus,
    removeOrderItem,
    requestBill,
    freeTable,
    openGuestModeForTable,
    resetDemoData,
  } = useRestaurant();

  const [zoneFilter, setZoneFilter] = useState<'Alle' | TableZone>('Alle');

  const statusCounts = useMemo(() => {
    return {
      frei: tables.filter((t) => t.status === 'frei').length,
      reserviert: tables.filter((t) => t.status === 'reserviert').length,
      belegt: tables.filter((t) => t.status === 'belegt').length,
      bezahlen: tables.filter((t) => t.status === 'bezahlen').length,
    };
  }, [tables]);

  const totalOpenRevenue = useMemo(
    () => tables.reduce((sum, t) => sum + getTableOpenTotal(t.id), 0),
    [getTableOpenTotal, tables]
  );

  const selectedTable = tables.find((t) => t.id === selectedTableId) || tables[0];
  const selectedOrder = selectedTable ? getTableOrder(selectedTable.id) : undefined;
  const selectedOpenTotal = selectedTable ? getTableOpenTotal(selectedTable.id) : 0;
  const selectedReservation = selectedTable
    ? getActiveReservationForTable(selectedTable.id)
    : undefined;

  const innenTables = tables.filter((t) => t.zone === 'Innenbereich');
  const terrasseTables = tables.filter((t) => t.zone === 'Terrasse');

  const renderTableCard = (table: RestaurantTable) => {
    const meta = TABLE_STATUS_META[table.status];
    const isSelected = table.id === selectedTable?.id;
    const openTotal = getTableOpenTotal(table.id);
    const activeRes = getActiveReservationForTable(table.id);
    const preorderQty =
      activeRes?.status === 'anstehend'
        ? activeRes.preorderItems.reduce((s, p) => s + p.quantity, 0)
        : 0;

    const shapeRadius =
      table.shape === 'round'
        ? 'rounded-full aspect-square max-w-[164px] mx-auto w-full'
        : table.shape === 'rect'
        ? 'rounded-xl min-h-[126px]'
        : 'rounded-xl min-h-[136px]';

    const colSpanClass = table.colSpan === 2 ? 'sm:col-span-2' : '';

    return (
      <button
        key={table.id}
        type="button"
        onClick={() => selectTable(table.id)}
        className={`group relative p-3.5 border text-left transition-all duration-150 flex flex-col justify-between cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${shapeRadius} ${colSpanClass} ${
          meta.surfaceClass
        } ${meta.borderClass} ${
          isSelected ? 'ring-2 ring-emerald-700 ring-offset-2 shadow-sm' : 'shadow-none'
        }`}
      >
        <div
          className={`flex items-center justify-between gap-2 w-full ${
            table.shape === 'round' ? 'px-2' : ''
          }`}
        >
          <span
            className={`font-display font-bold text-base tracking-tight tabular-nums ${
              table.status === 'belegt' ? 'text-white' : 'text-slate-900'
            }`}
          >
            {table.label}
          </span>
          <span
            className={`text-xs font-mono tabular-nums flex items-center gap-1 ${
              table.status === 'belegt' ? 'text-slate-300' : 'text-slate-600'
            }`}
          >
            <Users className="w-3 h-3" aria-hidden="true" />
            {table.seats}
          </span>
        </div>

        <div className={`my-1.5 ${table.shape === 'round' ? 'text-center px-1' : ''}`}>
          <div className="flex items-center gap-1.5 justify-start">
            {table.shape !== 'round' && (
              <span className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`} aria-hidden="true" />
            )}
            <span className={`text-xs font-semibold truncate ${meta.textClass}`}>
              {meta.shortLabel}
            </span>
          </div>

          {activeRes && (
            <p
              className={`text-[11px] truncate mt-0.5 ${
                table.status === 'belegt' ? 'text-slate-300' : 'text-slate-600'
              }`}
            >
              {activeRes.guestName}
              {activeRes.status === 'anstehend' ? ` · ${activeRes.time}` : ''}
            </p>
          )}
        </div>

        <div
          className={`flex items-center justify-between gap-2 text-xs ${
            table.shape === 'round' ? 'justify-center' : ''
          }`}
        >
          {openTotal > 0 ? (
            <span
              className={`font-mono font-semibold tabular-nums ${
                table.status === 'belegt' ? 'text-emerald-300' : 'text-slate-900'
              }`}
            >
              {formatEUR(openTotal)}
            </span>
          ) : preorderQty > 0 ? (
            <span className="text-[11px] font-medium text-amber-800 truncate">
              {preorderQty}× Preorder
            </span>
          ) : (
            <span
              className={`text-[11px] ${
                table.status === 'belegt' ? 'text-slate-400' : 'text-slate-400'
              }`}
            >
              {table.shape === 'rect' ? 'Tafel' : table.shape === 'round' ? 'Rundtisch' : 'Quadrat'}
            </span>
          )}
        </div>
      </button>
    );
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
      {/* Workspace Header Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Service &amp; Tisch-Map
          </h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 mt-1 tabular-nums">
            <span>
              <strong className="text-emerald-700 font-semibold">{statusCounts.frei}</strong> Frei
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <strong className="text-amber-700 font-semibold">{statusCounts.reserviert}</strong>{' '}
              Reserviert
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <strong className="text-slate-900 font-semibold">{statusCounts.belegt}</strong> Belegt
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <strong className="text-rose-700 font-semibold">{statusCounts.bezahlen}</strong>{' '}
              Bezahlen angefordert
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Offener Umsatz:{' '}
              <strong className="font-mono text-slate-900">{formatEUR(totalOpenRevenue)}</strong>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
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
                {zone === 'Alle' ? 'Alle Bereiche' : zone}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={resetDemoData}
            title="Demo-Daten zurücksetzen"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Demo Reset</span>
          </button>
        </div>
      </div>

      {/* Main Split: Interactive Floorplan + Table Detail Sidebar */}
      <div className="mt-6 grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Floorplan Canvas */}
        <div className="xl:col-span-8 space-y-6">
          {(zoneFilter === 'Alle' || zoneFilter === 'Innenbereich') && (
            <section className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Innenbereich (T1 – T8)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Fensterfront links · Bar &amp; Küchenausgabe rechts
                  </p>
                </div>
                <span className="text-xs font-mono text-slate-500 tabular-nums">
                  {innenTables.reduce((s, t) => s + t.seats, 0)} Plätze
                </span>
              </div>

              {/* Architectural landmarks + Floor Grid */}
              <div className="mt-4 space-y-4">
                <div className="flex items-center justify-between text-[11px] font-medium text-slate-400 px-1">
                  <span>Fensterfront / Eingang</span>
                  <span>Bar &amp; Küche</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 items-center">
                  {innenTables.map(renderTableCard)}
                </div>
              </div>
            </section>
          )}

          {(zoneFilter === 'Alle' || zoneFilter === 'Terrasse') && (
            <section className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Sonnenterrasse (T9 – T12)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Überdachter Außenbereich mit Innenhof-Blick
                  </p>
                </div>
                <span className="text-xs font-mono text-slate-500 tabular-nums">
                  {terrasseTables.reduce((s, t) => s + t.seats, 0)} Plätze
                </span>
              </div>

              <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-4 items-center">
                {terrasseTables.map(renderTableCard)}
              </div>
            </section>
          )}
        </div>

        {/* Right: Table Detail Sidebar */}
        <aside className="xl:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden xl:sticky xl:top-24">
          {selectedTable && (
            <div>
              {/* Sidebar Header */}
              <div className="p-5 border-b border-slate-200">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <h2 className="text-xl font-bold text-slate-900 font-display">
                        Tisch {selectedTable.label}
                      </h2>
                      <span
                        className={`text-xs font-semibold px-2 py-0.5 rounded-md border ${
                          selectedTable.status === 'belegt'
                            ? 'bg-slate-900 text-white border-slate-900'
                            : `${TABLE_STATUS_META[selectedTable.status].surfaceClass} ${
                                TABLE_STATUS_META[selectedTable.status].borderClass
                              } ${TABLE_STATUS_META[selectedTable.status].textClass}`
                        }`}
                      >
                        {TABLE_STATUS_META[selectedTable.status].label}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      {selectedTable.zone} · {selectedTable.seats} Sitzplätze
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => openGuestModeForTable(selectedTable.id)}
                    title="QR-Gastansicht für diesen Tisch öffnen"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>QR-Ansicht</span>
                  </button>
                </div>

                {/* Quick Actions */}
                <div className="mt-4 grid grid-cols-2 gap-2">
                  {selectedTable.status === 'frei' && (
                    <>
                      <button
                        type="button"
                        onClick={() => seatWalkIn(selectedTable.id)}
                        className="px-3 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>Walk-in belegen</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenNewReservation(selectedTable.id)}
                        className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Clock className="w-3.5 h-3.5" />
                        <span>Reservieren</span>
                      </button>
                    </>
                  )}

                  {selectedTable.status === 'reserviert' && selectedReservation && (
                    <>
                      <button
                        type="button"
                        onClick={() => checkInReservation(selectedReservation.id)}
                        className="px-3 py-2 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>Gast eingetroffen</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onOpenPreorderEdit(selectedReservation.id, selectedTable.id)
                        }
                        className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        <span>Preorder</span>
                      </button>
                    </>
                  )}

                  {(selectedTable.status === 'belegt' || selectedTable.status === 'bezahlen') && (
                    <>
                      <button
                        type="button"
                        onClick={() => onOpenWaiterOrder(selectedTable.id)}
                        className="px-3 py-2 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Bestellung aufnehmen</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenCheckout(selectedTable.id)}
                        disabled={selectedOpenTotal <= 0}
                        className="px-3 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-40 rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <CreditCard className="w-3.5 h-3.5" />
                        <span>Bezahlen / Kasse</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Linked Reservation Details */}
              {selectedReservation && (
                <div className="p-5 border-b border-slate-200 bg-slate-50/70 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700">
                      {selectedReservation.status === 'eingecheckt'
                        ? 'Aktiver Gast (Eingecheckt)'
                        : 'Anstehende Reservierung'}
                    </span>
                    <span className="text-xs font-mono text-slate-500 tabular-nums">
                      {formatDateDE(selectedReservation.date)} · {selectedReservation.time} Uhr
                    </span>
                  </div>

                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {selectedReservation.guestName}
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {selectedReservation.partySize} Personen · {selectedReservation.phone}
                    </p>
                    {selectedReservation.notes && (
                      <p className="text-xs text-slate-700 mt-1.5 bg-white border border-slate-200 rounded-md px-2.5 py-1.5">
                        Hinweis: {selectedReservation.notes}
                      </p>
                    )}
                  </div>

                  {/* Preorder Preview before check-in */}
                  {selectedReservation.status === 'anstehend' && (
                    <div className="pt-2 border-t border-slate-200">
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-xs font-semibold text-amber-900">
                          Preorder (Vorgemerkt)
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onOpenPreorderEdit(selectedReservation.id, selectedTable.id)
                          }
                          className="text-xs font-medium text-emerald-800 hover:underline cursor-pointer"
                        >
                          Bearbeiten
                        </button>
                      </div>
                      {selectedReservation.preorderItems.length === 0 ? (
                        <p className="text-xs text-slate-500">Keine Vorbestellungen hinterlegt.</p>
                      ) : (
                        <ul className="space-y-1">
                          {selectedReservation.preorderItems.map((p) => {
                            const menu = MENU_ITEMS.find((m) => m.id === p.menuItemId);
                            if (!menu) return null;
                            return (
                              <li
                                key={p.menuItemId}
                                className="flex items-center justify-between text-xs text-slate-700"
                              >
                                <span>
                                  <span className="font-mono text-slate-500 mr-1">
                                    {p.quantity}×
                                  </span>
                                  {menu.name}
                                </span>
                                <span className="font-mono tabular-nums text-slate-900">
                                  {formatEUR(menu.price * p.quantity)}
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                      {selectedReservation.preorderItems.length > 0 && (
                        <p className="text-[11px] text-amber-800 mt-2">
                          Wird bei „Gast eingetroffen“ automatisch in die Tischbestellung übernommen.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Active Table Order */}
              <div className="p-5">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                    <Utensils className="w-4 h-4 text-slate-500" aria-hidden="true" />
                    Laufende Tischbestellung
                  </h3>
                  {selectedOrder && (
                    <span className="text-xs font-mono text-slate-400 tabular-nums">
                      Seit {formatTime(selectedOrder.openedAt)}
                    </span>
                  )}
                </div>

                {!selectedOrder || selectedOrder.items.length === 0 ? (
                  <div className="py-6 text-center border border-dashed border-slate-200 rounded-lg">
                    <p className="text-xs text-slate-500">Noch keine Bestellungen am Tisch.</p>
                    {selectedTable.status !== 'frei' && (
                      <button
                        type="button"
                        onClick={() => onOpenWaiterOrder(selectedTable.id)}
                        className="mt-2.5 text-xs font-medium text-emerald-800 hover:underline cursor-pointer"
                      >
                        + Erste Position aufnehmen
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto pr-1">
                      {selectedOrder.items.map((item) => {
                        const isPaid = item.status === 'bezahlt';
                        return (
                          <div
                            key={item.id}
                            className={`py-2.5 flex items-start justify-between gap-2 ${
                              isPaid ? 'opacity-50' : ''
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-baseline gap-1.5">
                                <span className="font-mono text-xs font-semibold text-slate-600 tabular-nums">
                                  {item.quantity}×
                                </span>
                                <span className="text-sm font-medium text-slate-900 leading-snug">
                                  {item.name}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 mt-0.5">
                                <span>
                                  {item.orderedBy === 'preorder'
                                    ? 'Preorder'
                                    : item.orderedBy === 'gast'
                                    ? 'QR-Gast'
                                    : 'Kellner'}
                                </span>
                                <span aria-hidden="true">·</span>
                                <button
                                  type="button"
                                  disabled={isPaid}
                                  onClick={() =>
                                    updateOrderItemStatus(
                                      selectedTable.id,
                                      item.id,
                                      item.status === 'bestellt' ? 'serviert' : 'bestellt'
                                    )
                                  }
                                  className={`font-medium cursor-pointer ${
                                    isPaid
                                      ? 'text-slate-500'
                                      : item.status === 'serviert'
                                      ? 'text-emerald-700 hover:underline'
                                      : 'text-amber-700 hover:underline'
                                  }`}
                                >
                                  {isPaid
                                    ? 'Bezahlt'
                                    : item.status === 'serviert'
                                    ? 'Serviert'
                                    : 'In Küche (Bestellt)'}
                                </button>
                                {item.note && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="italic text-slate-600">{item.note}</span>
                                  </>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-mono text-sm tabular-nums text-slate-900">
                                {formatEUR(item.unitPrice * item.quantity)}
                              </span>
                              {!isPaid && (
                                <button
                                  type="button"
                                  onClick={() => removeOrderItem(selectedTable.id, item.id)}
                                  aria-label={`${item.name} entfernen`}
                                  className="p-1 text-slate-400 hover:text-rose-600 rounded transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="pt-3 border-t border-slate-200 flex items-center justify-between">
                      <span className="text-sm font-medium text-slate-600">Offene Zwischensumme</span>
                      <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
                        {formatEUR(selectedOpenTotal)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      {selectedTable.status === 'belegt' && selectedOpenTotal > 0 && (
                        <button
                          type="button"
                          onClick={() => requestBill(selectedTable.id, 'kellner')}
                          className="flex-1 px-3 py-2 text-xs font-medium text-rose-800 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors cursor-pointer"
                        >
                          Als „Bezahlen“ markieren
                        </button>
                      )}
                      {selectedOpenTotal === 0 && (
                        <button
                          type="button"
                          onClick={() => freeTable(selectedTable.id)}
                          className="flex-1 px-3 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Tisch freigeben</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {selectedTable.status === 'belegt' &&
                  (!selectedOrder || selectedOrder.items.length === 0) && (
                    <button
                      type="button"
                      onClick={() => freeTable(selectedTable.id)}
                      className="mt-3 w-full px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                    >
                      Tisch wieder auf „Frei“ setzen
                    </button>
                  )}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
