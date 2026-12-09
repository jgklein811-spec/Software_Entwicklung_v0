import React, { useMemo, useState } from 'react';
import {
  CreditCard,
  Minus,
  Plus,
  Receipt,
  Search,
  Send,
  ShoppingBag,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { MENU_ITEMS } from '../data/seedData';
import { useRestaurant } from '../context/RestaurantContext';
import { MenuCategory, MenuItem } from '../types/restaurant';
import { formatEUR, TABLE_STATUS_META } from '../utils/format';

interface GuestQRViewProps {
  onOpenCheckout: (tableId: string) => void;
}

const CATEGORIES: Array<'Alle' | MenuCategory> = [
  'Alle',
  'Vorspeisen',
  'Hauptgerichte',
  'Desserts',
  'Getränke',
];

const MenuDishImage: React.FC<{ item: MenuItem }> = ({ item }) => {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div className="w-full h-36 bg-slate-100 flex flex-col items-center justify-center text-slate-400">
        <UtensilsCrossed className="w-6 h-6 mb-1" aria-hidden="true" />
        <span className="text-[11px] font-medium text-slate-500">{item.category}</span>
      </div>
    );
  }
  return (
    <img
      src={item.imageUrl}
      alt={item.name}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-full h-36 object-cover bg-slate-100"
    />
  );
};

export const GuestQRView: React.FC<GuestQRViewProps> = ({ onOpenCheckout }) => {
  const {
    tables,
    guestTableId,
    openGuestModeForTable,
    getTableOrder,
    getTableOpenTotal,
    getActiveReservationForTable,
    addOrderItems,
    requestBill,
  } = useRestaurant();

  const [category, setCategory] = useState<'Alle' | MenuCategory>('Alle');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<Record<string, { quantity: number; note: string }>>({});
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isActiveOrderOpen, setIsActiveOrderOpen] = useState(false);

  const currentTable = tables.find((t) => t.id === guestTableId) || tables[0];
  const activeOrder = getTableOrder(currentTable.id);
  const openTotal = getTableOpenTotal(currentTable.id);
  const activeReservation = getActiveReservationForTable(currentTable.id);

  const filteredMenu = useMemo(() => {
    const q = search.trim().toLowerCase();
    return MENU_ITEMS.filter((item) => {
      const catOk = category === 'Alle' || item.category === category;
      const searchOk =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q);
      return catOk && searchOk;
    });
  }, [category, search]);

  const cartEntries = useMemo(() => {
    return Object.entries(cart)
      .filter(([, val]) => val.quantity > 0)
      .map(([menuItemId, val]) => {
        const item = MENU_ITEMS.find((m) => m.id === menuItemId);
        return { menuItemId, item, quantity: val.quantity, note: val.note };
      })
      .filter((e) => Boolean(e.item));
  }, [cart]);

  const cartCount = useMemo(
    () => cartEntries.reduce((s, e) => s + e.quantity, 0),
    [cartEntries]
  );

  const cartTotal = useMemo(
    () => cartEntries.reduce((s, e) => s + (e.item?.price || 0) * e.quantity, 0),
    [cartEntries]
  );

  const updateCartQty = (menuItemId: string, delta: number) => {
    setCart((prev) => {
      const curr = prev[menuItemId] || { quantity: 0, note: '' };
      const next = Math.max(0, curr.quantity + delta);
      return {
        ...prev,
        [menuItemId]: { ...curr, quantity: next },
      };
    });
  };

  const updateCartNote = (menuItemId: string, note: string) => {
    setCart((prev) => {
      const curr = prev[menuItemId] || { quantity: 1, note: '' };
      return {
        ...prev,
        [menuItemId]: { ...curr, note },
      };
    });
  };

  const handleSubmitOrder = () => {
    if (cartEntries.length === 0) return;
    addOrderItems(
      currentTable.id,
      cartEntries.map((e) => ({
        menuItemId: e.menuItemId,
        quantity: e.quantity,
        note: e.note,
      })),
      'gast'
    );
    setCart({});
    setIsCartOpen(false);
  };

  const unpaidOrderItems = (activeOrder?.items || []).filter((i) => i.status !== 'bezahlt');
  const statusMeta = TABLE_STATUS_META[currentTable.status];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 pb-28 space-y-6">
      {/* Guest Table Banner & Switcher */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-emerald-800">
            QR-Tischbestellung · {currentTable.zone} · {currentTable.seats} Plätze
          </p>
          <h1 className="text-2xl font-bold text-slate-900 mt-0.5">
            Willkommen am Tisch {currentTable.label}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Status: <span className="font-semibold text-slate-700">{statusMeta.label}</span>
            {activeReservation?.status === 'anstehend' &&
              ` · Reservierung für ${activeReservation.guestName} (${activeReservation.time} Uhr)`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <label htmlFor="guest-table-select" className="text-xs font-medium text-slate-600">
            Tisch wechseln:
          </label>
          <select
            id="guest-table-select"
            value={currentTable.id}
            onChange={(e) => openGuestModeForTable(e.target.value)}
            className="px-3 py-1.5 text-xs font-medium bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700 cursor-pointer"
          >
            {tables.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label} ({t.zone})
              </option>
            ))}
          </select>

          {unpaidOrderItems.length > 0 && (
            <button
              type="button"
              onClick={() => setIsActiveOrderOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
            >
              <Receipt className="w-3.5 h-3.5" />
              <span>Tischrechnung ({formatEUR(openTotal)})</span>
            </button>
          )}
        </div>
      </section>

      {/* Preorder Info Notice if Reservation is Pending */}
      {activeReservation?.status === 'anstehend' && activeReservation.preorderItems.length > 0 && (
        <div className="bg-amber-50/80 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-amber-950">
              Vorgemerkte Preorder für {activeReservation.guestName}
            </p>
            <p className="text-xs text-amber-900 mt-0.5">
              {activeReservation.preorderItems
                .map((p) => {
                  const m = MENU_ITEMS.find((item) => item.id === p.menuItemId);
                  return m ? `${p.quantity}× ${m.name}` : null;
                })
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          <span className="text-[11px] font-medium text-amber-900 shrink-0">
            Wird beim Check-in serviert
          </span>
        </div>
      )}

      {/* Menu Filter & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/60 rounded-lg overflow-x-auto">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                category === cat
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="relative sm:w-64">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Speisekarte durchsuchen..."
            className="w-full pl-9 pr-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
          />
        </div>
      </div>

      {/* Menu Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {filteredMenu.map((item) => {
          const qty = cart[item.id]?.quantity || 0;
          return (
            <article
              key={item.id}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between"
            >
              <div>
                <MenuDishImage item={item} />
                <div className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="text-base font-semibold text-slate-900 leading-snug">
                      {item.name}
                    </h2>
                    <span className="font-mono text-sm font-semibold tabular-nums text-slate-900 shrink-0">
                      {formatEUR(item.price)}
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                    {item.description}
                  </p>

                  <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500">
                    <span>{item.category}</span>
                    {item.dietary && item.dietary.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-emerald-800 font-medium">
                          {item.dietary.join(' · ')}
                        </span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">ca. {item.prepTimeMin} Min.</span>
                  </div>
                </div>
              </div>

              <div className="px-4 pb-4 pt-2 border-t border-slate-100 flex items-center justify-between gap-3">
                {qty === 0 ? (
                  <button
                    type="button"
                    onClick={() => updateCartQty(item.id, 1)}
                    className="w-full py-2 px-3 text-xs font-medium text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>In den Warenkorb</span>
                  </button>
                ) : (
                  <div className="w-full space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-slate-700">Menge</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => updateCartQty(item.id, -1)}
                          aria-label={`${item.name} entfernen`}
                          className="w-8 h-8 flex items-center justify-center rounded-md border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-6 text-center text-sm font-mono font-semibold tabular-nums">
                          {qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateCartQty(item.id, 1)}
                          aria-label={`${item.name} hinzufügen`}
                          className="w-8 h-8 flex items-center justify-center rounded-md border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={cart[item.id]?.note || ''}
                      onChange={(e) => updateCartNote(item.id, e.target.value)}
                      placeholder="Sonderwunsch (optional)..."
                      className="w-full px-2.5 py-1 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-1 focus:ring-emerald-700"
                    />
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {/* Compact Sticky Cart Bar (<= 64px height) */}
      {cartCount > 0 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-lg">
          <button
            type="button"
            onClick={() => setIsCartOpen(true)}
            className="w-full px-5 py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl shadow-lg flex items-center justify-between gap-4 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <ShoppingBag className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              <span className="text-sm font-semibold tabular-nums">
                Warenkorb ({cartCount})
              </span>
            </div>
            <div className="flex items-center gap-3">
              <span className="font-mono text-sm font-bold tabular-nums">
                {formatEUR(cartTotal)}
              </span>
              <span className="text-xs font-medium text-emerald-300">Bestellen →</span>
            </div>
          </button>
        </div>
      )}

      {/* Cart Review Modal */}
      {isCartOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-slate-950/50 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="guest-cart-title"
        >
          <div className="bg-white border border-slate-200 rounded-t-2xl sm:rounded-xl shadow-xl w-full max-w-lg max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 id="guest-cart-title" className="text-base font-semibold text-slate-900">
                  Bestellung für Tisch {currentTable.label}
                </h2>
                <p className="text-xs text-slate-500">
                  Wird direkt an Küche und Service übermittelt.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCartOpen(false)}
                aria-label="Warenkorb schließen"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 px-5">
              {cartEntries.map((entry) => {
                if (!entry.item) return null;
                return (
                  <div key={entry.menuItemId} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-900">{entry.item.name}</p>
                      {entry.note && (
                        <p className="text-xs text-slate-500 italic mt-0.5">{entry.note}</p>
                      )}
                      <p className="text-xs font-mono tabular-nums text-slate-500 mt-0.5">
                        {formatEUR(entry.item.price)} / Stk.
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateCartQty(entry.menuItemId, -1)}
                        className="w-7 h-7 flex items-center justify-center rounded border border-slate-200 text-slate-700 cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-5 text-center text-sm font-mono font-semibold tabular-nums">
                        {entry.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateCartQty(entry.menuItemId, 1)}
                        className="w-7 h-7 flex items-center justify-center rounded border border-slate-200 text-slate-700 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="px-5 py-4 border-t border-slate-200 bg-slate-50 space-y-3">
              <div className="flex items-center justify-between text-sm font-bold text-slate-900">
                <span>Bestellwert</span>
                <span className="font-mono tabular-nums">{formatEUR(cartTotal)}</span>
              </div>
              <button
                type="button"
                onClick={handleSubmitOrder}
                className="w-full py-2.5 px-4 text-sm font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>Bestellung an Tisch {currentTable.label} senden</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Active Table Bill Drawer / Modal for Guest */}
      {isActiveOrderOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-slate-950/50 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="guest-bill-title"
        >
          <div className="bg-white border border-slate-200 rounded-t-2xl sm:rounded-xl shadow-xl w-full max-w-lg max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 id="guest-bill-title" className="text-base font-semibold text-slate-900">
                  Aktuelle Tischrechnung · {currentTable.label}
                </h2>
                <p className="text-xs text-slate-500">
                  Übersicht aller bestellten Speisen &amp; Getränke
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsActiveOrderOpen(false)}
                aria-label="Rechnung schließen"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 px-5">
              {unpaidOrderItems.map((item) => (
                <div key={item.id} className="py-3 flex items-center justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900">
                      <span className="font-mono text-xs text-slate-500 mr-1.5">
                        {item.quantity}×
                      </span>
                      {item.name}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {item.status === 'serviert' ? 'Serviert' : 'In Zubereitung'}
                      {item.orderedBy === 'preorder' ? ' · Preorder' : ''}
                    </p>
                  </div>
                  <span className="font-mono tabular-nums font-medium text-slate-900 shrink-0">
                    {formatEUR(item.unitPrice * item.quantity)}
                  </span>
                </div>
              ))}
            </div>

            <div className="px-5 py-4 border-t border-slate-200 bg-slate-50 space-y-3">
              <div className="flex items-center justify-between text-base font-bold text-slate-900">
                <span>Offener Gesamtbetrag</span>
                <span className="font-mono tabular-nums">{formatEUR(openTotal)}</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    requestBill(currentTable.id, 'gast');
                    setIsActiveOrderOpen(false);
                  }}
                  className="py-2.5 px-3 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                >
                  Kellner zum Zahlen rufen
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsActiveOrderOpen(false);
                    onOpenCheckout(currentTable.id);
                  }}
                  className="py-2.5 px-3 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>Jetzt online bezahlen</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
