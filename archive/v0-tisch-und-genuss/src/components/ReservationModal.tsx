import React, { useMemo, useState } from 'react';
import { Minus, Plus, ShoppingBag, X } from 'lucide-react';
import { MENU_ITEMS } from '../data/seedData';
import { useRestaurant } from '../context/RestaurantContext';
import { MenuCategory, PreorderEntry } from '../types/restaurant';
import { formatEUR, getTodayISO } from '../utils/format';

interface ReservationModalProps {
  isOpen: boolean;
  defaultTableId?: string;
  onClose: () => void;
}

const NOTE_SUGGESTIONS = ['Kinderstuhl', 'Allergie: Nüsse', 'Laktosefrei', 'Geburtstag', 'Ruhiger Platz'];
const CATEGORIES: MenuCategory[] = ['Vorspeisen', 'Hauptgerichte', 'Desserts', 'Getränke'];

export const ReservationModal: React.FC<ReservationModalProps> = ({
  isOpen,
  defaultTableId,
  onClose,
}) => {
  const { tables, createReservation } = useRestaurant();

  const [guestName, setGuestName] = useState('');
  const [phone, setPhone] = useState('');
  const [partySize, setPartySize] = useState(2);
  const [date, setDate] = useState(getTodayISO());
  const [time, setTime] = useState('19:00');
  const [tableId, setTableId] = useState(defaultTableId || 'T1');
  const [notes, setNotes] = useState('');
  const [includePreorder, setIncludePreorder] = useState(false);
  const [activeCategory, setActiveCategory] = useState<MenuCategory>('Vorspeisen');
  const [preorderMap, setPreorderMap] = useState<Record<string, { quantity: number; note: string }>>({});
  const [error, setError] = useState('');

  React.useEffect(() => {
    if (isOpen) {
      setTableId(defaultTableId || tables.find((t) => t.status === 'frei')?.id || tables[0]?.id || 'T1');
      setError('');
    }
  }, [defaultTableId, isOpen, tables]);

  const preorderEntries = useMemo<PreorderEntry[]>(() => {
    return Object.entries(preorderMap)
      .filter(([, val]) => val.quantity > 0)
      .map(([menuItemId, val]) => ({
        menuItemId,
        quantity: val.quantity,
        note: val.note.trim() || undefined,
      }));
  }, [preorderMap]);

  const preorderTotal = useMemo(() => {
    return preorderEntries.reduce((sum, entry) => {
      const item = MENU_ITEMS.find((m) => m.id === entry.menuItemId);
      return sum + (item ? item.price * entry.quantity : 0);
    }, 0);
  }, [preorderEntries]);

  const preorderCount = useMemo(
    () => preorderEntries.reduce((sum, entry) => sum + entry.quantity, 0),
    [preorderEntries]
  );

  if (!isOpen) return null;

  const updatePreorderQty = (menuItemId: string, delta: number) => {
    setPreorderMap((prev) => {
      const current = prev[menuItemId] || { quantity: 0, note: '' };
      const nextQty = Math.max(0, current.quantity + delta);
      return {
        ...prev,
        [menuItemId]: { ...current, quantity: nextQty },
      };
    });
  };

  const appendNoteTag = (tag: string) => {
    setNotes((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return tag;
      if (trimmed.toLowerCase().includes(tag.toLowerCase())) return prev;
      return `${trimmed}, ${tag}`;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!guestName.trim()) {
      setError('Bitte geben Sie einen Gastnamen ein.');
      return;
    }
    if (!phone.trim()) {
      setError('Bitte geben Sie eine Telefonnummer oder Kontaktinfo an.');
      return;
    }

    createReservation({
      guestName,
      phone,
      partySize,
      date,
      time,
      tableId,
      notes,
      preorderItems: preorderEntries,
    });

    setGuestName('');
    setPhone('');
    setPartySize(2);
    setNotes('');
    setPreorderMap({});
    setIncludePreorder(false);
    onClose();
  };

  const categoryItems = MENU_ITEMS.filter((item) => item.category === activeCategory);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="res-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 id="res-modal-title" className="text-lg font-semibold text-slate-900">
              Neue Tischreservierung
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Optional mit Vorbestellung (Preorder) für eine reibungslose Ankunft.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Dialog schließen"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {error && (
            <div className="p-3 text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-lg">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="res-guest" className="block text-xs font-medium text-slate-700 mb-1.5">
                Gastname *
              </label>
              <input
                id="res-guest"
                type="text"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="z. B. Familie Lindner"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700"
              />
            </div>
            <div>
              <label htmlFor="res-phone" className="block text-xs font-medium text-slate-700 mb-1.5">
                Telefon / Kontakt *
              </label>
              <input
                id="res-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="z. B. +49 171 1234567"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <label htmlFor="res-party" className="block text-xs font-medium text-slate-700 mb-1.5">
                Personen
              </label>
              <input
                id="res-party"
                type="number"
                min={1}
                max={12}
                value={partySize}
                onChange={(e) => setPartySize(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>
            <div>
              <label htmlFor="res-date" className="block text-xs font-medium text-slate-700 mb-1.5">
                Datum
              </label>
              <input
                id="res-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>
            <div>
              <label htmlFor="res-time" className="block text-xs font-medium text-slate-700 mb-1.5">
                Uhrzeit
              </label>
              <input
                id="res-time"
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>
            <div>
              <label htmlFor="res-table" className="block text-xs font-medium text-slate-700 mb-1.5">
                Tisch
              </label>
              <select
                id="res-table"
                value={tableId}
                onChange={(e) => setTableId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700"
              >
                {tables.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label} · {t.seats} Pl. ({t.zone === 'Innenbereich' ? 'Innen' : 'Terrasse'})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="res-notes" className="block text-xs font-medium text-slate-700">
                Notizen &amp; Sonderwünsche
              </label>
              <span className="text-[11px] text-slate-400">Schnellauswahl anklicken</span>
            </div>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {NOTE_SUGGESTIONS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => appendNoteTag(tag)}
                  className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
                >
                  + {tag}
                </button>
              ))}
            </div>
            <textarea
              id="res-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="z. B. Kinderstuhl, Allergiehinweise, Anlass..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
            />
          </div>

          {/* Preorder Section */}
          <div className="border-t border-slate-200 pt-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <ShoppingBag className="w-4 h-4 text-emerald-800" aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    Preorder (Vorbestellung bei Reservierung)
                  </p>
                  <p className="text-xs text-slate-500">
                    Vorgemerkte Artikel werden beim Check-in automatisch auf den Tisch gebucht.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIncludePreorder((v) => !v)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  includePreorder
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {includePreorder ? 'Auswahl ausblenden' : `Speisen wählen${preorderCount > 0 ? ` (${preorderCount})` : ''}`}
              </button>
            </div>

            {includePreorder && (
              <div className="mt-4 space-y-3">
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
                  {CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setActiveCategory(cat)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        activeCategory === cat
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg max-h-56 overflow-y-auto">
                  {categoryItems.map((item) => {
                    const qty = preorderMap[item.id]?.quantity || 0;
                    return (
                      <div
                        key={item.id}
                        className="px-3 py-2.5 flex items-center justify-between gap-3 bg-white hover:bg-slate-50/70"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-slate-900 truncate">{item.name}</p>
                          <p className="text-xs text-slate-500 font-mono tabular-nums">
                            {formatEUR(item.price)}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => updatePreorderQty(item.id, -1)}
                            disabled={qty === 0}
                            aria-label={`${item.name} entfernen`}
                            className="w-8 h-8 flex items-center justify-center rounded-md border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-6 text-center text-sm font-mono tabular-nums font-medium text-slate-900">
                            {qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => updatePreorderQty(item.id, 1)}
                            aria-label={`${item.name} hinzufügen`}
                            className="w-8 h-8 flex items-center justify-center rounded-md border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {preorderCount > 0 && (
              <div className="mt-3 px-3.5 py-2.5 bg-amber-50/80 border border-amber-200 rounded-lg flex items-center justify-between text-xs">
                <span className="font-medium text-amber-950">
                  Preorder (Vorgemerkt): {preorderCount} Artikel
                </span>
                <span className="font-mono font-semibold tabular-nums text-amber-950">
                  {formatEUR(preorderTotal)}
                </span>
              </div>
            )}
          </div>
        </form>

        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
          >
            Abbrechen
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            className="px-5 py-2 text-sm font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors cursor-pointer"
          >
            Reservierung speichern
          </button>
        </div>
      </div>
    </div>
  );
};
