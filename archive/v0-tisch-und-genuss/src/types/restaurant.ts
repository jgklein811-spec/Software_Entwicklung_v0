export type TableStatus = 'frei' | 'reserviert' | 'belegt' | 'bezahlen';

export type TableZone = 'Innenbereich' | 'Terrasse';

export type TableShape = 'round' | 'square' | 'rect';

export interface RestaurantTable {
  id: string;
  number: number;
  label: string;
  seats: number;
  zone: TableZone;
  shape: TableShape;
  /** Grid coordinates (1-based) within the zone layout */
  col: number;
  row: number;
  colSpan?: number;
  status: TableStatus;
  currentOrderId?: string;
  activeReservationId?: string;
}

export type MenuCategory = 'Vorspeisen' | 'Hauptgerichte' | 'Desserts' | 'Getränke';

export interface MenuItem {
  id: string;
  name: string;
  description: string;
  price: number;
  category: MenuCategory;
  dietary?: string[];
  allergens?: string;
  imageUrl: string;
  prepTimeMin: number;
}

export type OrderItemStatus = 'bestellt' | 'serviert' | 'bezahlt';

export type OrderOrigin = 'kellner' | 'gast' | 'preorder';

export interface OrderItem {
  id: string;
  menuItemId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  note?: string;
  status: OrderItemStatus;
  orderedBy: OrderOrigin;
  createdAt: string;
}

export interface TableOrder {
  id: string;
  tableId: string;
  items: OrderItem[];
  openedAt: string;
  paymentRequestedAt?: string;
}

export type ReservationStatus = 'anstehend' | 'eingecheckt' | 'abgeschlossen' | 'storniert';

export interface PreorderEntry {
  menuItemId: string;
  quantity: number;
  note?: string;
}

export interface Reservation {
  id: string;
  guestName: string;
  phone: string;
  partySize: number;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  tableId: string;
  notes: string;
  status: ReservationStatus;
  preorderItems: PreorderEntry[];
  createdAt: string;
}

export type PaymentMethod = 'Karte' | 'Apple Pay' | 'Google Pay' | 'Bar';

export type SplitMode = 'gesamt' | 'geteilt' | 'einzelposten';

export interface Receipt {
  id: string;
  receiptNumber: string;
  tableId: string;
  tableLabel: string;
  items: OrderItem[];
  subtotal: number;
  tipAmount: number;
  tipPercent: number;
  vatAmount: number;
  total: number;
  paymentMethod: PaymentMethod;
  splitMode: SplitMode;
  splitCount?: number;
  paidAt: string;
  guestName?: string;
}

export type AppViewMode = 'floorplan' | 'reservations' | 'guest' | 'qrcodes';

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  type: 'success' | 'info' | 'warning';
}
