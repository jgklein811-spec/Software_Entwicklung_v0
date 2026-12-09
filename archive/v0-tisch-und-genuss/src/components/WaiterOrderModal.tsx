import React, { useMemo, useState } from 'react';
import { Minus, Plus, Search, X } from 'lucide-react';
import { MENU_ITEMS } from '../data/seedData';
import { useRestaurant } from '../context/RestaurantContext';
import { MenuCategory, PreorderEntry } from '../types/restaurant';
import { formatEUR } from '../utils/format';

interface WaiterOrderModalProps {
  isOpen: boolean;
  mode: 'order' | 'preorder';
  tableId: string;
  reservationId?: string;
  initialPreorders?: PreorderEntry[];
  onClose: () => void;
}

const CATEGORIES: Array<'Alle' | MenuCategory> = [
  'Alle',
  'Vorspeisen',
  'Hauptgerichte',
  'Desserts',
  'Getränke',
];

export const WaiterOrderModal: React.FC<WaiterOrderModalProps> = ({
  isOpen,
  mode,
  tableId,
  reservationId,
  initialPreorders = [],
  onClose,
}) => {
  const { addOrderItems, updateReservationPreorders } = useRestaurant();

  const [category, setCategory] = useState<'Alle' | MenuCategory>('Alle');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<Record<string, { quantity: number; note: string }>>({});

  React.useEffect(() => {
    if (isOpen) {
      setSearch('');
      setCategory('Alle');
      if (mode === 'preorder') {
        const init: Record<string, { quantity: number; note: string }> = {};
        initialPreorders.forEach((p) => {
          init[p.menuItemId] = { quantity: p.quantity, note: p.note || '' };
        });
        setCart(init);
      } else {
        setCart({});
      }
    }
  }, [initialPreorders, isOpen, mode]);

  const filteredMenu = useMemo(() => {
    const q = search.trim().toLowerCase();
    return MENU_ITEMS.filter((item) => {
      const catOk = category === 'Alle' || item.category === category;
      const searchOk =
        !q || item.name.toLowerCase().includes(q) || item.description.toLowerCase().includes(q);
      return catOk && searchOk;
    });
  }, [category, search]);

  const selectedList = useMemo(() => {
    return Object.entries(cart)
      .filter(([, val]) => val.quantity > 0)
      .map(([menuItemId, val]) => {
        const item = MENU_ITEMS.find((m) => m.id === menuItemId);
        return {
          menuItemId,
          item,
          quantity: val.quantity,
          note: val.note,
        };
      })
      .filter((entry) => entry.item);
  }, [cart]);

  const totalAmount = useMemo(
    () => selectedList.reduce((sum, entry) => sum + (entry.item?.price || 0) * entry.quantity, 0),
    [selectedList]
  );

  const totalCount = useMemo(
    () => selectedList.reduce((sum, entry) => sum + entry.quantity, 0),
    [selectedList]
  );

  if (!isOpen) return null;

  const updateQty = (menuItemId: string, delta: number) => {
    setCart((prev) => {
      const current = prev[menuItemId] || { quantity: 0, note: '' };
      const next = Math.max(0, current.quantity + delta);
      return {
        ...prev,
        [menuItemId]: { ...current, quantity: next },
      };
    });
  };

  const updateNote = (menuItemId: string, note: string) => {
    setCart((prev) => {
      const current = prev[menuItemId] || { quantity: 1, note: '' };
      return {
        ...prev,
        [menuItemId]: { ...current, note },
      };
    });
  };

  const handleConfirm = () => {
    if (mode === 'preorder' && reservationId) {
      updateReservationPreorders(
        reservationId,
        selectedList.map((e) => ({
          menuItemId: e.menuItemId,
          quantity: e.quantity,
          note: e.note.trim() || undefined,
        }))
      );
      onClose();
      return;
    }

    if (selectedList.length > 0) {
      addOrderItems(
        tableId,
        selectedList.map((e) => ({
          menuItemId: e.menuItemId,
          quantity: e.quantity,
          note: e.note.trim() || undefined,
        })),
        'kellner'
      );
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="waiter-order-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 id="waiter-order-title" className="text-lg font-semibold text-slate-900">
              {mode === 'preorder'
                ? `Preorder verwalten · Tisch ${tableId}`
                : `Kellner-Bestellung · Tisch ${tableId}`}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {mode === 'preorder'
                ? 'Vorgemerkte Artikel werden bei Ankunft automatisch auf den Tisch gebucht.'
                : 'Artikel werden direkt an Küche und Bar übermittelt.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Schließen"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-3 border-b border-slate-100 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Gericht oder Getränk suchen..."
              className="w-full pl-9 pr-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
            />
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  category === cat
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 px-6">
          {filteredMenu.map((item) => {
            const entry = cart[item.id];
            const qty = entry?.quantity || 0;
            return (
              <div key={item.id} className="py-3 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <span className="text-sm font-medium text-slate-900">{item.name}</span>
                      <span className="text-xs text-slate-400">· {item.category}</span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">{item.description}</p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-sm font-mono font-medium tabular-nums text-slate-900">
                      {formatEUR(item.price)}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => updateQty(item.id, -1)}
                        disabled={qty === 0}
                        aria-label={`${item.name} weniger`}
                        className="w-8 h-8 flex items-center justify-center rounded-md border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-6 text-center text-sm font-mono tabular-nums font-semibold">
                        {qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateQty(item.id, 1)}
                        aria-label={`${item.name} mehr`}
                        className="w-8 h-8 flex items-center justify-center rounded-md border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
                {qty > 0 && (
                  <input
                    type="text"
                    value={entry?.note || ''}
                    onChange={(e) => updateNote(item.id, e.target.value)}
                    placeholder="Sonderwunsch / Notiz für Küche (z. B. ohne Sauce)..."
                    className="w-full px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-1 focus:ring-emerald-700"
                  />
                )}
              </div>
            );
          })}
          {filteredMenu.length === 0 && (
            <div className="py-10 text-center text-sm text-slate-500">
              Keine Speisen oder Getränke gefunden.
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-4">
          <div className="text-sm">
            <span className="text-slate-600">Auswahl: </span>
            <span className="font-semibold text-slate-900 tabular-nums">{totalCount} Artikel</span>
            <span className="mx-2 text-slate-300">|</span>
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {formatEUR(totalAmount)}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Abbrechen
            </button>
            <button
              type="button"
              disabled={mode === 'order' && totalCount === 0}
              onClick={handleConfirm}
              className="px-5 py-2 text-sm font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-40 rounded-lg transition-colors cursor-pointer"
            >
              {mode === 'preorder' ? 'Preorder speichern' : 'Bestellung senden'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
