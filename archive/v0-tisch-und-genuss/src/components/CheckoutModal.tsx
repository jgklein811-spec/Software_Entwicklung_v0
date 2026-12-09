import React, { useMemo, useState } from 'react';
import {
  Banknote,
  Check,
  CreditCard,
  Printer,
  Receipt as ReceiptIcon,
  Smartphone,
  Split,
  X,
} from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import { PaymentMethod, Receipt, SplitMode } from '../types/restaurant';
import { formatEUR, formatTime } from '../utils/format';

interface CheckoutModalProps {
  isOpen: boolean;
  tableId: string;
  onClose: () => void;
}

const TIP_PRESETS = [0, 5, 10, 15];
const PAYMENT_METHODS: Array<{ id: PaymentMethod; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'Karte', label: 'EC / Kreditkarte', icon: CreditCard },
  { id: 'Apple Pay', label: 'Apple Pay', icon: Smartphone },
  { id: 'Google Pay', label: 'Google Pay', icon: Smartphone },
  { id: 'Bar', label: 'Barzahlung', icon: Banknote },
];

export const CheckoutModal: React.FC<CheckoutModalProps> = ({ isOpen, tableId, onClose }) => {
  const { tables, getTableOrder, getActiveReservationForTable, completeCheckout, addToast } =
    useRestaurant();

  const table = tables.find((t) => t.id === tableId);
  const order = getTableOrder(tableId);
  const reservation = getActiveReservationForTable(tableId);

  const unpaidItems = useMemo(
    () => (order?.items || []).filter((item) => item.status !== 'bezahlt'),
    [order]
  );

  const [splitMode, setSplitMode] = useState<SplitMode>('gesamt');
  const [splitCount, setSplitCount] = useState(2);
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [tipPercent, setTipPercent] = useState<number>(10);
  const [customTipInput, setCustomTipInput] = useState<string>('');
  const [isCustomTip, setIsCustomTip] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Karte');
  const [freeTableAfterPay, setFreeTableAfterPay] = useState(true);
  const [receipt, setReceipt] = useState<Receipt | null>(null);

  React.useEffect(() => {
    if (isOpen) {
      setSplitMode('gesamt');
      setSplitCount(2);
      setSelectedItemIds(unpaidItems.map((i) => i.id));
      setTipPercent(10);
      setCustomTipInput('');
      setIsCustomTip(false);
      setPaymentMethod('Karte');
      setFreeTableAfterPay(true);
      setReceipt(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, tableId]);

  const baseSubtotal = useMemo(() => {
    if (splitMode === 'einzelposten') {
      return unpaidItems
        .filter((item) => selectedItemIds.includes(item.id))
        .reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
    }
    const full = unpaidItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
    if (splitMode === 'geteilt' && splitCount > 1) {
      return full / splitCount;
    }
    return full;
  }, [selectedItemIds, splitCount, splitMode, unpaidItems]);

  const tipAmount = useMemo(() => {
    if (isCustomTip) {
      const parsed = Number(customTipInput.replace(',', '.'));
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    }
    return (baseSubtotal * tipPercent) / 100;
  }, [baseSubtotal, customTipInput, isCustomTip, tipPercent]);

  const grandTotal = baseSubtotal + tipAmount;
  const includedVat = baseSubtotal - baseSubtotal / 1.19;

  if (!isOpen || !table) return null;

  const toggleItemSelection = (id: string) => {
    setSelectedItemIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handlePay = () => {
    const generated = completeCheckout({
      tableId,
      tipAmount,
      tipPercent: isCustomTip ? 0 : tipPercent,
      paymentMethod,
      splitMode,
      splitCount: splitMode === 'geteilt' ? splitCount : undefined,
      selectedItemIds: splitMode === 'einzelposten' ? selectedItemIds : undefined,
      freeTableAfterPay,
    });
    if (generated) {
      setReceipt(generated);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 id="checkout-title" className="text-lg font-semibold text-slate-900">
              {receipt ? `Quittung · ${receipt.receiptNumber}` : `Kasse & Checkout · ${table.label}`}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {receipt
                ? `Bezahlt am ${new Date(receipt.paidAt).toLocaleDateString('de-DE')} um ${formatTime(receipt.paidAt)} Uhr`
                : `${table.zone} · ${table.seats} Plätze${reservation ? ` · ${reservation.guestName}` : ''}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kasse schließen"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        {receipt ? (
          <div className="flex-1 overflow-y-auto p-6 bg-slate-50/70">
            <div className="max-w-md mx-auto bg-white border border-slate-200 rounded-xl p-6 shadow-xs">
              <div className="text-center border-b border-dashed border-slate-200 pb-4">
                <div className="w-10 h-10 mx-auto mb-2 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center">
                  <Check className="w-5 h-5" />
                </div>
                <p className="font-display font-bold text-base text-slate-900">Tisch &amp; Genuss</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Maximilianstraße 42 · 80539 München
                </p>
                <p className="text-xs font-mono text-slate-600 mt-2">
                  {receipt.receiptNumber} · {receipt.tableLabel}
                </p>
                {receipt.guestName && (
                  <p className="text-xs text-slate-600 mt-0.5">Gast: {receipt.guestName}</p>
                )}
              </div>

              <div className="py-4 border-b border-dashed border-slate-200 space-y-2">
                {receipt.items.map((item) => (
                  <div key={item.id} className="flex items-start justify-between gap-3 text-xs">
                    <div className="min-w-0 flex-1">
                      <span className="font-mono text-slate-500 mr-1.5">{item.quantity}×</span>
                      <span className="text-slate-900 font-medium">{item.name}</span>
                      {item.orderedBy === 'preorder' && (
                        <span className="ml-1.5 text-[11px] text-amber-800">(Preorder)</span>
                      )}
                    </div>
                    <span className="font-mono tabular-nums text-slate-900 shrink-0">
                      {formatEUR(item.unitPrice * item.quantity)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="py-4 space-y-1.5 text-xs border-b border-dashed border-slate-200">
                {receipt.splitMode === 'geteilt' && receipt.splitCount && (
                  <div className="flex justify-between text-slate-600">
                    <span>Anteil ({receipt.splitCount} Personen)</span>
                    <span>1/{receipt.splitCount}</span>
                  </div>
                )}
                <div className="flex justify-between text-slate-600">
                  <span>Zwischensumme</span>
                  <span className="font-mono tabular-nums">{formatEUR(receipt.subtotal)}</span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>Darin enthaltene MwSt. (19 %)</span>
                  <span className="font-mono tabular-nums">{formatEUR(receipt.vatAmount)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>
                    Trinkgeld {receipt.tipPercent > 0 ? `(${receipt.tipPercent} %)` : ''}
                  </span>
                  <span className="font-mono tabular-nums">{formatEUR(receipt.tipAmount)}</span>
                </div>
                <div className="flex justify-between text-base font-bold text-slate-900 pt-2">
                  <span>Gesamtbetrag</span>
                  <span className="font-mono tabular-nums">{formatEUR(receipt.total)}</span>
                </div>
              </div>

              <div className="pt-4 flex items-center justify-between text-xs text-slate-600">
                <span>Zahlungsart: {receipt.paymentMethod}</span>
                <span>Bezahlt</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {unpaidItems.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                Für diesen Tisch liegen aktuell keine offenen Positionen vor.
              </div>
            ) : (
              <>
                {/* Split Mode Selector */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                      <Split className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                      Abrechnungsart
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 p-1 bg-slate-100 rounded-lg">
                    {(
                      [
                        { id: 'gesamt', label: 'Gesamtbetrag' },
                        { id: 'geteilt', label: 'Gleichmäßig teilen' },
                        { id: 'einzelposten', label: 'Einzelposten' },
                      ] as Array<{ id: SplitMode; label: string }>
                    ).map((mode) => (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => setSplitMode(mode.id)}
                        className={`py-2 px-3 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                          splitMode === mode.id
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>

                  {splitMode === 'geteilt' && (
                    <div className="mt-3 p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between">
                      <span className="text-xs font-medium text-slate-700">
                        Anzahl der Zahler (Split-Bill)
                      </span>
                      <div className="flex items-center gap-1.5">
                        {[2, 3, 4, 5, 6].map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => setSplitCount(n)}
                            className={`w-8 h-8 text-xs font-mono font-semibold rounded-md border transition-colors cursor-pointer ${
                              splitCount === n
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                            }`}
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Line Items */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-slate-700">
                      Offene Positionen ({unpaidItems.length})
                    </span>
                    {splitMode === 'einzelposten' && (
                      <span className="text-xs text-slate-500">
                        Positionen zum Bezahlen anhaken
                      </span>
                    )}
                  </div>
                  <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-52 overflow-y-auto">
                    {unpaidItems.map((item) => {
                      const isChecked = selectedItemIds.includes(item.id);
                      return (
                        <div
                          key={item.id}
                          onClick={
                            splitMode === 'einzelposten'
                              ? () => toggleItemSelection(item.id)
                              : undefined
                          }
                          className={`px-3.5 py-2.5 flex items-center justify-between gap-3 text-sm ${
                            splitMode === 'einzelposten' ? 'cursor-pointer hover:bg-slate-50' : ''
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {splitMode === 'einzelposten' && (
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => toggleItemSelection(item.id)}
                                onClick={(e) => e.stopPropagation()}
                                className="w-4 h-4 accent-emerald-800 rounded cursor-pointer"
                              />
                            )}
                            <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0">
                              {item.quantity}×
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-slate-900 truncate">
                                {item.name}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {item.orderedBy === 'preorder'
                                  ? 'Aus Preorder'
                                  : item.orderedBy === 'gast'
                                  ? 'QR-Bestellung'
                                  : 'Kellner'}
                                {item.note ? ` · ${item.note}` : ''}
                              </p>
                            </div>
                          </div>
                          <span className="font-mono text-sm tabular-nums font-medium text-slate-900 shrink-0">
                            {formatEUR(item.unitPrice * item.quantity)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Tip Selection */}
                <div>
                  <span className="block text-xs font-semibold text-slate-700 mb-2">
                    Trinkgeld auswählen
                  </span>
                  <div className="grid grid-cols-5 gap-2">
                    {TIP_PRESETS.map((pct) => {
                      const active = !isCustomTip && tipPercent === pct;
                      return (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => {
                            setIsCustomTip(false);
                            setTipPercent(pct);
                          }}
                          className={`py-2 px-2 text-xs font-mono font-medium rounded-lg border transition-colors cursor-pointer ${
                            active
                              ? 'bg-emerald-800 text-white border-emerald-800'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {pct} %
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => setIsCustomTip(true)}
                      className={`py-2 px-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                        isCustomTip
                          ? 'bg-emerald-800 text-white border-emerald-800'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      Eigener €
                    </button>
                  </div>

                  {isCustomTip && (
                    <div className="mt-2.5 flex items-center gap-2">
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        value={customTipInput}
                        onChange={(e) => setCustomTipInput(e.target.value)}
                        placeholder="z. B. 5.00"
                        className="w-36 px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                      />
                      <span className="text-xs text-slate-500">EUR Trinkgeld</span>
                    </div>
                  )}
                </div>

                {/* Payment Methods */}
                <div>
                  <span className="block text-xs font-semibold text-slate-700 mb-2">
                    Zahlungsart
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {PAYMENT_METHODS.map((pm) => {
                      const Icon = pm.icon;
                      const active = paymentMethod === pm.id;
                      return (
                        <button
                          key={pm.id}
                          type="button"
                          onClick={() => setPaymentMethod(pm.id)}
                          className={`p-3 rounded-lg border text-left transition-colors flex flex-col gap-1.5 cursor-pointer ${
                            active
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                          <span className="text-xs font-medium">{pm.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Summary Box */}
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2 text-sm">
                  <div className="flex justify-between text-slate-600">
                    <span>
                      Zwischensumme
                      {splitMode === 'geteilt' ? ` (1/${splitCount} Anteil)` : ''}
                    </span>
                    <span className="font-mono tabular-nums">{formatEUR(baseSubtotal)}</span>
                  </div>
                  <div className="flex justify-between text-xs text-slate-500">
                    <span>Inkl. 19 % MwSt.</span>
                    <span className="font-mono tabular-nums">{formatEUR(includedVat)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Trinkgeld</span>
                    <span className="font-mono tabular-nums">{formatEUR(tipAmount)}</span>
                  </div>
                  <div className="pt-2 border-t border-slate-200 flex justify-between text-base font-bold text-slate-900">
                    <span>Zu zahlen</span>
                    <span className="font-mono tabular-nums">{formatEUR(grandTotal)}</span>
                  </div>

                  {splitMode !== 'einzelposten' && (
                    <label className="pt-2 flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={freeTableAfterPay}
                        onChange={(e) => setFreeTableAfterPay(e.target.checked)}
                        className="w-4 h-4 accent-emerald-800 rounded cursor-pointer"
                      />
                      Tisch nach Zahlung automatisch auf „Frei“ setzen
                    </label>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          {receipt ? (
            <>
              <button
                type="button"
                onClick={() => {
                  addToast('Beleg gedruckt', `${receipt.receiptNumber} an Bondrucker gesendet.`, 'info');
                }}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                Beleg drucken
              </button>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg cursor-pointer"
              >
                <ReceiptIcon className="w-4 h-4" />
                Fertig
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Abbrechen
              </button>
              <button
                type="button"
                disabled={baseSubtotal <= 0}
                onClick={handlePay}
                className="px-5 py-2 text-sm font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-40 rounded-lg transition-colors cursor-pointer"
              >
                Jetzt {formatEUR(grandTotal)} bezahlen
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
