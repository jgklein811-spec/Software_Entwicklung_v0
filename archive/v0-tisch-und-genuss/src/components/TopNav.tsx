import React from 'react';
import { CalendarPlus } from 'lucide-react';
import { useRestaurant } from '../context/RestaurantContext';
import { AppViewMode } from '../types/restaurant';

interface TopNavProps {
  onOpenNewReservation: () => void;
}

const NAV_ITEMS: Array<{ id: AppViewMode; label: string }> = [
  { id: 'floorplan', label: 'Kellner / Tisch-Map' },
  { id: 'reservations', label: 'Reservierungen' },
  { id: 'guest', label: 'Gast (QR-Ansicht)' },
  { id: 'qrcodes', label: 'QR-Codes' },
];

export const TopNav: React.FC<TopNavProps> = ({ onOpenNewReservation }) => {
  const { activeView, setActiveView } = useRestaurant();

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 lg:gap-8">
        {/* Zone 1: Single-element Brand Wordmark */}
        <button
          type="button"
          onClick={() => setActiveView('floorplan')}
          className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 font-display whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 rounded-md"
        >
          Tisch &amp; Genuss
        </button>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav
          aria-label="Ansichten"
          className="hidden md:flex items-center gap-6 lg:gap-8 text-sm font-medium"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`relative py-5 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 rounded-sm ${
                  isActive ? 'text-slate-900 font-semibold' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-0.5 bg-emerald-700"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onOpenNewReservation}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2"
          >
            <CalendarPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Neue Reservierung</span>
          </button>
        </div>
      </div>

      {/* Compact mobile navigation row */}
      <nav
        aria-label="Mobile Navigation"
        className="flex md:hidden items-center gap-1 px-3 py-1.5 border-t border-slate-100 overflow-x-auto bg-slate-50/70"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveView(item.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                isActive
                  ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
};
