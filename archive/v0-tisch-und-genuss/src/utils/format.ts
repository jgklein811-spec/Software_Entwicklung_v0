import { ReservationStatus, TableStatus } from '../types/restaurant';

export function formatEUR(amount: number): string {
  return new Intl.NumberFormat('de-DE', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatTime(isoOrTime: string): string {
  if (/^\d{2}:\d{2}$/.test(isoOrTime)) return isoOrTime;
  const date = new Date(isoOrTime);
  if (Number.isNaN(date.getTime())) return isoOrTime;
  return date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
}

export function formatDateDE(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}.${parts[1]}.${parts[0]}`;
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTomorrowISO(): string {
  const now = new Date();
  now.setDate(now.getDate() + 1);
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const TABLE_STATUS_META: Record<
  TableStatus,
  {
    label: string;
    shortLabel: string;
    surfaceClass: string;
    borderClass: string;
    textClass: string;
    dotClass: string;
  }
> = {
  frei: {
    label: 'Frei',
    shortLabel: 'Frei',
    surfaceClass: 'bg-emerald-50/70 hover:bg-emerald-50',
    borderClass: 'border-emerald-300',
    textClass: 'text-emerald-800',
    dotClass: 'bg-emerald-600',
  },
  reserviert: {
    label: 'Reserviert',
    shortLabel: 'Reserviert',
    surfaceClass: 'bg-amber-50/80 hover:bg-amber-50',
    borderClass: 'border-amber-300',
    textClass: 'text-amber-900',
    dotClass: 'bg-amber-600',
  },
  belegt: {
    label: 'Belegt',
    shortLabel: 'Belegt',
    surfaceClass: 'bg-slate-900 hover:bg-slate-800',
    borderClass: 'border-slate-900',
    textClass: 'text-white',
    dotClass: 'bg-sky-400',
  },
  bezahlen: {
    label: 'Bezahlen angefordert',
    shortLabel: 'Kasse offen',
    surfaceClass: 'bg-rose-50 hover:bg-rose-100/80',
    borderClass: 'border-rose-400',
    textClass: 'text-rose-900',
    dotClass: 'bg-rose-600',
  },
};

export const RESERVATION_STATUS_META: Record<
  ReservationStatus,
  { label: string; textClass: string; bgClass: string }
> = {
  anstehend: {
    label: 'Anstehend',
    textClass: 'text-amber-900',
    bgClass: 'bg-amber-100/80',
  },
  eingecheckt: {
    label: 'Eingecheckt',
    textClass: 'text-emerald-900',
    bgClass: 'bg-emerald-100/80',
  },
  abgeschlossen: {
    label: 'Abgeschlossen',
    textClass: 'text-slate-700',
    bgClass: 'bg-slate-100',
  },
  storniert: {
    label: 'Storniert',
    textClass: 'text-rose-800',
    bgClass: 'bg-rose-100/70',
  },
};
