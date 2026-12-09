import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createInitialOrders,
  createInitialReservations,
  INITIAL_TABLES,
  MENU_ITEMS,
} from '../data/seedData';
import {
  AppViewMode,
  OrderItem,
  OrderItemStatus,
  OrderOrigin,
  PaymentMethod,
  PreorderEntry,
  Receipt,
  Reservation,
  RestaurantTable,
  SplitMode,
  TableOrder,
  ToastMessage,
} from '../types/restaurant';
import { formatEUR, getTodayISO } from '../utils/format';

const STORAGE_KEY = 'tisch_genuss_pos_state_v1';

interface PersistedState {
  tables: RestaurantTable[];
  reservations: Reservation[];
  orders: Record<string, TableOrder>;
  receipts: Receipt[];
}

interface NewReservationInput {
  guestName: string;
  phone: string;
  partySize: number;
  date: string;
  time: string;
  tableId: string;
  notes: string;
  preorderItems: PreorderEntry[];
}

interface CheckoutParams {
  tableId: string;
  tipAmount: number;
  tipPercent: number;
  paymentMethod: PaymentMethod;
  splitMode: SplitMode;
  splitCount?: number;
  selectedItemIds?: string[];
  freeTableAfterPay: boolean;
}

interface RestaurantContextValue {
  tables: RestaurantTable[];
  reservations: Reservation[];
  orders: Record<string, TableOrder>;
  receipts: Receipt[];
  activeView: AppViewMode;
  selectedTableId: string;
  guestTableId: string;
  toasts: ToastMessage[];
  setActiveView: (view: AppViewMode) => void;
  selectTable: (tableId: string) => void;
  openGuestModeForTable: (tableId: string) => void;
  jumpToTableOnMap: (tableId: string) => void;
  createReservation: (input: NewReservationInput) => Reservation;
  updateReservationPreorders: (reservationId: string, preorderItems: PreorderEntry[]) => void;
  checkInReservation: (reservationId: string) => void;
  cancelReservation: (reservationId: string) => void;
  seatWalkIn: (tableId: string) => void;
  addOrderItems: (
    tableId: string,
    items: Array<{ menuItemId: string; quantity: number; note?: string }>,
    orderedBy: OrderOrigin
  ) => void;
  updateOrderItemStatus: (tableId: string, itemId: string, status: OrderItemStatus) => void;
  removeOrderItem: (tableId: string, itemId: string) => void;
  requestBill: (tableId: string, requestedBy?: 'gast' | 'kellner') => void;
  completeCheckout: (params: CheckoutParams) => Receipt | null;
  freeTable: (tableId: string) => void;
  resetDemoData: () => void;
  addToast: (title: string, description?: string, type?: ToastMessage['type']) => void;
  dismissToast: (id: string) => void;
  getTableOrder: (tableId: string) => TableOrder | undefined;
  getTableOpenTotal: (tableId: string) => number;
  getActiveReservationForTable: (tableId: string) => Reservation | undefined;
}

const RestaurantContext = createContext<RestaurantContextValue | null>(null);

function loadInitialState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PersistedState;
      if (
        Array.isArray(parsed.tables) &&
        parsed.tables.length > 0 &&
        Array.isArray(parsed.reservations) &&
        parsed.orders
      ) {
        return parsed;
      }
    }
  } catch {
    // Fallback to seed data
  }
  return {
    tables: INITIAL_TABLES,
    reservations: createInitialReservations(),
    orders: createInitialOrders(),
    receipts: [],
  };
}

function uid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}-${Date.now().toString(36)}`;
}

export const RestaurantProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<PersistedState>(() => loadInitialState());
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Parse URL params for QR simulation (?table=T4&mode=guest)
  const [activeView, setActiveViewState] = useState<AppViewMode>(() => {
    const params = new URLSearchParams(window.location.search);
    const mode = params.get('mode');
    if (mode === 'guest') return 'guest';
    if (mode === 'reservations') return 'reservations';
    if (mode === 'qrcodes') return 'qrcodes';
    return 'floorplan';
  });

  const [selectedTableId, setSelectedTableId] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    const tbl = params.get('table');
    if (tbl && INITIAL_TABLES.some((t) => t.id === tbl)) return tbl;
    return 'T4';
  });

  const [guestTableId, setGuestTableId] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    const tbl = params.get('table');
    if (tbl && INITIAL_TABLES.some((t) => t.id === tbl)) return tbl;
    return 'T2';
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors
    }
  }, [state]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    (title: string, description?: string, type: ToastMessage['type'] = 'success') => {
      const id = uid('toast');
      setToasts((prev) => [...prev.slice(-3), { id, title, description, type }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  const syncUrlParams = useCallback((view: AppViewMode, tableId?: string) => {
    try {
      const url = new URL(window.location.href);
      if (view === 'guest') {
        url.searchParams.set('mode', 'guest');
        if (tableId) url.searchParams.set('table', tableId);
      } else if (view === 'floorplan') {
        url.searchParams.delete('mode');
        url.searchParams.delete('table');
      } else {
        url.searchParams.set('mode', view);
        url.searchParams.delete('table');
      }
      window.history.replaceState({}, '', url.toString());
    } catch {
      // Ignore history API restrictions
    }
  }, []);

  const setActiveView = useCallback(
    (view: AppViewMode) => {
      setActiveViewState(view);
      syncUrlParams(view, view === 'guest' ? guestTableId : undefined);
    },
    [guestTableId, syncUrlParams]
  );

  const selectTable = useCallback((tableId: string) => {
    setSelectedTableId(tableId);
  }, []);

  const openGuestModeForTable = useCallback(
    (tableId: string) => {
      setGuestTableId(tableId);
      setActiveViewState('guest');
      syncUrlParams('guest', tableId);
      addToast(`QR-Ansicht für ${tableId} geöffnet`, 'Sie sehen nun die mobile Gast-Bestellansicht.', 'info');
    },
    [addToast, syncUrlParams]
  );

  const jumpToTableOnMap = useCallback(
    (tableId: string) => {
      setSelectedTableId(tableId);
      setActiveViewState('floorplan');
      syncUrlParams('floorplan');
    },
    [syncUrlParams]
  );

  const getTableOrder = useCallback(
    (tableId: string): TableOrder | undefined => {
      const table = state.tables.find((t) => t.id === tableId);
      if (!table?.currentOrderId) return undefined;
      return state.orders[table.currentOrderId];
    },
    [state.orders, state.tables]
  );

  const getTableOpenTotal = useCallback(
    (tableId: string): number => {
      const order = getTableOrder(tableId);
      if (!order) return 0;
      return order.items
        .filter((item) => item.status !== 'bezahlt')
        .reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
    },
    [getTableOrder]
  );

  const getActiveReservationForTable = useCallback(
    (tableId: string): Reservation | undefined => {
      const table = state.tables.find((t) => t.id === tableId);
      if (table?.activeReservationId) {
        const direct = state.reservations.find((r) => r.id === table.activeReservationId);
        if (direct && direct.status !== 'storniert' && direct.status !== 'abgeschlossen') {
          return direct;
        }
      }
      return state.reservations.find(
        (r) => r.tableId === tableId && (r.status === 'anstehend' || r.status === 'eingecheckt')
      );
    },
    [state.reservations, state.tables]
  );

  const createReservation = useCallback(
    (input: NewReservationInput): Reservation => {
      const newRes: Reservation = {
        id: uid('res'),
        guestName: input.guestName.trim(),
        phone: input.phone.trim(),
        partySize: input.partySize,
        date: input.date,
        time: input.time,
        tableId: input.tableId,
        notes: input.notes.trim(),
        status: 'anstehend',
        preorderItems: input.preorderItems,
        createdAt: new Date().toISOString(),
      };

      const today = getTodayISO();

      setState((prev) => {
        const updatedTables = prev.tables.map((t) => {
          if (t.id !== input.tableId) return t;
          // Mark table as reserved if reservation is for today and table is currently free
          if (input.date === today && t.status === 'frei') {
            return { ...t, status: 'reserviert' as const, activeReservationId: newRes.id };
          }
          if (!t.activeReservationId && input.date === today) {
            return { ...t, activeReservationId: newRes.id };
          }
          return t;
        });

        return {
          ...prev,
          tables: updatedTables,
          reservations: [newRes, ...prev.reservations],
        };
      });

      const preorderCount = input.preorderItems.reduce((s, p) => s + p.quantity, 0);
      addToast(
        'Reservierung gespeichert',
        `${newRes.guestName} · Tisch ${newRes.tableId} um ${newRes.time} Uhr${
          preorderCount > 0 ? ` (${preorderCount} Preorder-Artikel)` : ''
        }`,
        'success'
      );

      return newRes;
    },
    [addToast]
  );

  const updateReservationPreorders = useCallback(
    (reservationId: string, preorderItems: PreorderEntry[]) => {
      setState((prev) => ({
        ...prev,
        reservations: prev.reservations.map((r) =>
          r.id === reservationId ? { ...r, preorderItems } : r
        ),
      }));
      const count = preorderItems.reduce((s, p) => s + p.quantity, 0);
      addToast(
        'Preorder aktualisiert',
        count > 0 ? `${count} Positionen für die Ankunft vorgemerkt.` : 'Vorbestellung geleert.',
        'success'
      );
    },
    [addToast]
  );

  const checkInReservation = useCallback(
    (reservationId: string) => {
      let checkedInGuest = '';
      let transferredCount = 0;
      let targetTable = '';

      setState((prev) => {
        const reservation = prev.reservations.find((r) => r.id === reservationId);
        if (!reservation) return prev;

        checkedInGuest = reservation.guestName;
        targetTable = reservation.tableId;
        const table = prev.tables.find((t) => t.id === reservation.tableId);
        if (!table) return prev;

        const existingOrderId = table.currentOrderId;
        const orderId = existingOrderId || uid(`ord-${table.id.toLowerCase()}`);
        const existingOrder = existingOrderId ? prev.orders[existingOrderId] : undefined;

        const preorderOrderItems: OrderItem[] = reservation.preorderItems
          .map((entry) => {
            const menuItem = MENU_ITEMS.find((m) => m.id === entry.menuItemId);
            if (!menuItem || entry.quantity <= 0) return null;
            return {
              id: uid('oi'),
              menuItemId: menuItem.id,
              name: menuItem.name,
              unitPrice: menuItem.price,
              quantity: entry.quantity,
              note: entry.note,
              status: 'bestellt' as const,
              orderedBy: 'preorder' as const,
              createdAt: new Date().toISOString(),
            };
          })
          .filter(Boolean) as OrderItem[];

        transferredCount = preorderOrderItems.reduce((s, i) => s + i.quantity, 0);

        const updatedOrder: TableOrder = existingOrder
          ? {
              ...existingOrder,
              items: [...existingOrder.items, ...preorderOrderItems],
            }
          : {
              id: orderId,
              tableId: table.id,
              openedAt: new Date().toISOString(),
              items: preorderOrderItems,
            };

        return {
          ...prev,
          reservations: prev.reservations.map((r) =>
            r.id === reservationId ? { ...r, status: 'eingecheckt' } : r
          ),
          tables: prev.tables.map((t) =>
            t.id === table.id
              ? {
                  ...t,
                  status: t.status === 'bezahlen' ? 'bezahlen' : 'belegt',
                  currentOrderId: orderId,
                  activeReservationId: reservation.id,
                }
              : t
          ),
          orders: {
            ...prev.orders,
            [orderId]: updatedOrder,
          },
        };
      });

      if (checkedInGuest) {
        addToast(
          `${checkedInGuest} eingecheckt`,
          transferredCount > 0
            ? `Tisch ${targetTable} ist belegt · ${transferredCount} Preorder-Artikel in aktive Bestellung übernommen.`
            : `Tisch ${targetTable} ist jetzt belegt.`,
          'success'
        );
      }
    },
    [addToast]
  );

  const cancelReservation = useCallback(
    (reservationId: string) => {
      let guestName = '';
      setState((prev) => {
        const res = prev.reservations.find((r) => r.id === reservationId);
        if (!res) return prev;
        guestName = res.guestName;

        const nextReservations = prev.reservations.map((r) =>
          r.id === reservationId ? { ...r, status: 'storniert' as const } : r
        );

        const nextTables = prev.tables.map((t) => {
          if (t.id !== res.tableId || t.activeReservationId !== reservationId) return t;
          const nextUpcoming = nextReservations.find(
            (r) => r.tableId === t.id && r.status === 'anstehend' && r.date === getTodayISO()
          );
          return {
            ...t,
            status:
              t.status === 'reserviert'
                ? nextUpcoming
                  ? ('reserviert' as const)
                  : ('frei' as const)
                : t.status,
            activeReservationId: nextUpcoming?.id,
          };
        });

        return {
          ...prev,
          reservations: nextReservations,
          tables: nextTables,
        };
      });

      if (guestName) {
        addToast('Reservierung storniert', `${guestName} wurde auf storniert gesetzt.`, 'info');
      }
    },
    [addToast]
  );

  const seatWalkIn = useCallback(
    (tableId: string) => {
      setState((prev) => {
        const table = prev.tables.find((t) => t.id === tableId);
        if (!table) return prev;
        const orderId = table.currentOrderId || uid(`ord-${tableId.toLowerCase()}`);
        const existingOrder = table.currentOrderId ? prev.orders[table.currentOrderId] : undefined;

        return {
          ...prev,
          tables: prev.tables.map((t) =>
            t.id === tableId ? { ...t, status: 'belegt', currentOrderId: orderId } : t
          ),
          orders: {
            ...prev.orders,
            [orderId]: existingOrder || {
              id: orderId,
              tableId,
              openedAt: new Date().toISOString(),
              items: [],
            },
          },
        };
      });
      addToast(`Tisch ${tableId} belegt`, 'Walk-in Gast platziert.', 'success');
    },
    [addToast]
  );

  const addOrderItems = useCallback(
    (
      tableId: string,
      items: Array<{ menuItemId: string; quantity: number; note?: string }>,
      orderedBy: OrderOrigin
    ) => {
      if (items.length === 0) return;

      const newOrderItems: OrderItem[] = items
        .map((entry) => {
          const menuItem = MENU_ITEMS.find((m) => m.id === entry.menuItemId);
          if (!menuItem || entry.quantity <= 0) return null;
          return {
            id: uid('oi'),
            menuItemId: menuItem.id,
            name: menuItem.name,
            unitPrice: menuItem.price,
            quantity: entry.quantity,
            note: entry.note?.trim() || undefined,
            status: 'bestellt' as const,
            orderedBy,
            createdAt: new Date().toISOString(),
          };
        })
        .filter(Boolean) as OrderItem[];

      if (newOrderItems.length === 0) return;

      setState((prev) => {
        const table = prev.tables.find((t) => t.id === tableId);
        if (!table) return prev;

        const orderId = table.currentOrderId || uid(`ord-${tableId.toLowerCase()}`);
        const existingOrder = table.currentOrderId ? prev.orders[table.currentOrderId] : undefined;

        const updatedOrder: TableOrder = existingOrder
          ? {
              ...existingOrder,
              items: [...existingOrder.items, ...newOrderItems],
            }
          : {
              id: orderId,
              tableId,
              openedAt: new Date().toISOString(),
              items: newOrderItems,
            };

        return {
          ...prev,
          tables: prev.tables.map((t) =>
            t.id === tableId
              ? {
                  ...t,
                  status: t.status === 'bezahlen' ? 'bezahlen' : 'belegt',
                  currentOrderId: orderId,
                }
              : t
          ),
          orders: {
            ...prev.orders,
            [orderId]: updatedOrder,
          },
        };
      });

      const totalQty = newOrderItems.reduce((s, i) => s + i.quantity, 0);
      addToast(
        'Bestellung gesendet',
        `${totalQty} ${totalQty === 1 ? 'Artikel' : 'Artikel'} für Tisch ${tableId} an Küche/Bar übermittelt.`,
        'success'
      );
    },
    [addToast]
  );

  const updateOrderItemStatus = useCallback(
    (tableId: string, itemId: string, status: OrderItemStatus) => {
      setState((prev) => {
        const table = prev.tables.find((t) => t.id === tableId);
        if (!table?.currentOrderId) return prev;
        const order = prev.orders[table.currentOrderId];
        if (!order) return prev;

        return {
          ...prev,
          orders: {
            ...prev.orders,
            [order.id]: {
              ...order,
              items: order.items.map((item) => (item.id === itemId ? { ...item, status } : item)),
            },
          },
        };
      });
    },
    []
  );

  const removeOrderItem = useCallback(
    (tableId: string, itemId: string) => {
      setState((prev) => {
        const table = prev.tables.find((t) => t.id === tableId);
        if (!table?.currentOrderId) return prev;
        const order = prev.orders[table.currentOrderId];
        if (!order) return prev;

        return {
          ...prev,
          orders: {
            ...prev.orders,
            [order.id]: {
              ...order,
              items: order.items.filter((item) => item.id !== itemId),
            },
          },
        };
      });
      addToast('Position storniert', `Artikel von Tisch ${tableId} entfernt.`, 'info');
    },
    [addToast]
  );

  const requestBill = useCallback(
    (tableId: string, requestedBy: 'gast' | 'kellner' = 'gast') => {
      setState((prev) => {
        const table = prev.tables.find((t) => t.id === tableId);
        if (!table) return prev;
        const orderId = table.currentOrderId;
        const order = orderId ? prev.orders[orderId] : undefined;

        return {
          ...prev,
          tables: prev.tables.map((t) => (t.id === tableId ? { ...t, status: 'bezahlen' } : t)),
          orders:
            orderId && order
              ? {
                  ...prev.orders,
                  [orderId]: {
                    ...order,
                    paymentRequestedAt: new Date().toISOString(),
                  },
                }
              : prev.orders,
        };
      });

      addToast(
        `Bezahlen angefordert (${tableId})`,
        requestedBy === 'gast'
          ? 'Der Gast möchte bezahlen. Tisch ist auf der Map markiert.'
          : 'Rechnung vorbereitet.',
        'warning'
      );
    },
    [addToast]
  );

  const completeCheckout = useCallback(
    (params: CheckoutParams): Receipt | null => {
      const table = state.tables.find((t) => t.id === params.tableId);
      if (!table?.currentOrderId) return null;
      const order = state.orders[table.currentOrderId];
      if (!order) return null;

      const unpaidItems = order.items.filter((i) => i.status !== 'bezahlt');
      if (unpaidItems.length === 0) return null;

      let paidItems: OrderItem[] = unpaidItems;
      if (params.splitMode === 'einzelposten' && params.selectedItemIds?.length) {
        paidItems = unpaidItems.filter((i) => params.selectedItemIds!.includes(i.id));
      }

      if (paidItems.length === 0) return null;

      const fullUnpaidSubtotal = paidItems.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
      const subtotal =
        params.splitMode === 'geteilt' && params.splitCount && params.splitCount > 1
          ? Number((fullUnpaidSubtotal / params.splitCount).toFixed(2))
          : Number(fullUnpaidSubtotal.toFixed(2));

      const total = Number((subtotal + params.tipAmount).toFixed(2));
      const vatAmount = Number((subtotal - subtotal / 1.19).toFixed(2));

      const activeRes = state.reservations.find(
        (r) => r.id === table.activeReservationId && r.status === 'eingecheckt'
      );

      const receipt: Receipt = {
        id: uid('rcp'),
        receiptNumber: `BON-${new Date().getFullYear()}-${String(state.receipts.length + 1042)}`,
        tableId: table.id,
        tableLabel: `${table.label} (${table.zone})`,
        items: paidItems,
        subtotal,
        tipAmount: Number(params.tipAmount.toFixed(2)),
        tipPercent: params.tipPercent,
        vatAmount,
        total,
        paymentMethod: params.paymentMethod,
        splitMode: params.splitMode,
        splitCount: params.splitCount,
        paidAt: new Date().toISOString(),
        guestName: activeRes?.guestName,
      };

      const paidItemIds = new Set(paidItems.map((i) => i.id));
      const remainingAfter =
        params.splitMode === 'einzelposten'
          ? unpaidItems.filter((i) => !paidItemIds.has(i.id))
          : [];

      const allSettled = params.splitMode !== 'einzelposten' || remainingAfter.length === 0;

      setState((prev) => {
        const nextOrders = { ...prev.orders };
        if (allSettled && params.freeTableAfterPay) {
          delete nextOrders[order.id];
        } else {
          nextOrders[order.id] = {
            ...order,
            items: order.items.map((item) =>
              params.splitMode === 'einzelposten'
                ? paidItemIds.has(item.id)
                  ? { ...item, status: 'bezahlt' }
                  : item
                : params.splitMode === 'gesamt'
                ? { ...item, status: 'bezahlt' }
                : item
            ),
          };
        }

        const nextReservations =
          allSettled && activeRes
            ? prev.reservations.map((r) =>
                r.id === activeRes.id ? { ...r, status: 'abgeschlossen' as const } : r
              )
            : prev.reservations;

        const nextTables = prev.tables.map((t) => {
          if (t.id !== table.id) return t;
          if (allSettled && params.freeTableAfterPay) {
            return {
              ...t,
              status: 'frei' as const,
              currentOrderId: undefined,
              activeReservationId: undefined,
            };
          }
          return t;
        });

        return {
          ...prev,
          tables: nextTables,
          orders: nextOrders,
          reservations: nextReservations,
          receipts: [receipt, ...prev.receipts],
        };
      });

      addToast(
        'Checkout abgeschlossen',
        `${formatEUR(total)} via ${params.paymentMethod} verbucht (${receipt.receiptNumber}).`,
        'success'
      );

      return receipt;
    },
    [addToast, state.orders, state.receipts.length, state.reservations, state.tables]
  );

  const freeTable = useCallback(
    (tableId: string) => {
      setState((prev) => {
        const table = prev.tables.find((t) => t.id === tableId);
        if (!table) return prev;
        const nextOrders = { ...prev.orders };
        if (table.currentOrderId) {
          delete nextOrders[table.currentOrderId];
        }

        const nextReservations = prev.reservations.map((r) =>
          r.id === table.activeReservationId && r.status === 'eingecheckt'
            ? { ...r, status: 'abgeschlossen' as const }
            : r
        );

        const upcomingToday = nextReservations.find(
          (r) => r.tableId === tableId && r.status === 'anstehend' && r.date === getTodayISO()
        );

        return {
          ...prev,
          orders: nextOrders,
          reservations: nextReservations,
          tables: prev.tables.map((t) =>
            t.id === tableId
              ? {
                  ...t,
                  status: upcomingToday ? ('reserviert' as const) : ('frei' as const),
                  currentOrderId: undefined,
                  activeReservationId: upcomingToday?.id,
                }
              : t
          ),
        };
      });
      addToast(`Tisch ${tableId} freigegeben`, 'Tisch steht wieder für neue Gäste bereit.', 'info');
    },
    [addToast]
  );

  const resetDemoData = useCallback(() => {
    const fresh: PersistedState = {
      tables: INITIAL_TABLES,
      reservations: createInitialReservations(),
      orders: createInitialOrders(),
      receipts: [],
    };
    setState(fresh);
    setSelectedTableId('T4');
    addToast('Demo-Daten zurückgesetzt', 'Alle Tische, Reservierungen und Bestellungen wurden erneuert.', 'info');
  }, [addToast]);

  return (
    <RestaurantContext.Provider
      value={{
        tables: state.tables,
        reservations: state.reservations,
        orders: state.orders,
        receipts: state.receipts,
        activeView,
        selectedTableId,
        guestTableId,
        toasts,
        setActiveView,
        selectTable,
        openGuestModeForTable,
        jumpToTableOnMap,
        createReservation,
        updateReservationPreorders,
        checkInReservation,
        cancelReservation,
        seatWalkIn,
        addOrderItems,
        updateOrderItemStatus,
        removeOrderItem,
        requestBill,
        completeCheckout,
        freeTable,
        resetDemoData,
        addToast,
        dismissToast,
        getTableOrder,
        getTableOpenTotal,
        getActiveReservationForTable,
      }}
    >
      {children}
    </RestaurantContext.Provider>
  );
};

export function useRestaurant(): RestaurantContextValue {
  const ctx = useContext(RestaurantContext);
  if (!ctx) {
    throw new Error('useRestaurant must be used inside RestaurantProvider');
  }
  return ctx;
}
