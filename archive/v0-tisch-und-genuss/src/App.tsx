import React, { useState } from 'react';
import { CheckoutModal } from './components/CheckoutModal';
import { FloorplanView } from './components/FloorplanView';
import { GuestQRView } from './components/GuestQRView';
import { QRCodeManagerView } from './components/QRCodeManagerView';
import { ReservationModal } from './components/ReservationModal';
import { ReservationsListView } from './components/ReservationsListView';
import { ToastContainer } from './components/ToastContainer';
import { TopNav } from './components/TopNav';
import { WaiterOrderModal } from './components/WaiterOrderModal';
import { RestaurantProvider, useRestaurant } from './context/RestaurantContext';

const AppShell: React.FC = () => {
  const { activeView, reservations } = useRestaurant();

  const [reservationModalState, setReservationModalState] = useState<{
    isOpen: boolean;
    tableId?: string;
  }>({ isOpen: false });

  const [orderModalState, setOrderModalState] = useState<{
    isOpen: boolean;
    mode: 'order' | 'preorder';
    tableId: string;
    reservationId?: string;
  }>({ isOpen: false, mode: 'order', tableId: 'T1' });

  const [checkoutTableId, setCheckoutTableId] = useState<string | null>(null);

  const openNewReservation = (tableId?: string) => {
    setReservationModalState({ isOpen: true, tableId });
  };

  const openWaiterOrder = (tableId: string) => {
    setOrderModalState({ isOpen: true, mode: 'order', tableId });
  };

  const openPreorderEdit = (reservationId: string, tableId: string) => {
    setOrderModalState({ isOpen: true, mode: 'preorder', tableId, reservationId });
  };

  const activePreorders =
    orderModalState.mode === 'preorder' && orderModalState.reservationId
      ? reservations.find((r) => r.id === orderModalState.reservationId)?.preorderItems || []
      : [];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <TopNav onOpenNewReservation={() => openNewReservation()} />

      <main className="flex-1">
        {activeView === 'floorplan' && (
          <FloorplanView
            onOpenNewReservation={openNewReservation}
            onOpenWaiterOrder={openWaiterOrder}
            onOpenPreorderEdit={openPreorderEdit}
            onOpenCheckout={(tableId) => setCheckoutTableId(tableId)}
          />
        )}

        {activeView === 'reservations' && (
          <ReservationsListView
            onOpenNewReservation={() => openNewReservation()}
            onOpenPreorderEdit={openPreorderEdit}
          />
        )}

        {activeView === 'guest' && (
          <GuestQRView onOpenCheckout={(tableId) => setCheckoutTableId(tableId)} />
        )}

        {activeView === 'qrcodes' && <QRCodeManagerView />}
      </main>

      <ReservationModal
        isOpen={reservationModalState.isOpen}
        defaultTableId={reservationModalState.tableId}
        onClose={() => setReservationModalState({ isOpen: false })}
      />

      <WaiterOrderModal
        isOpen={orderModalState.isOpen}
        mode={orderModalState.mode}
        tableId={orderModalState.tableId}
        reservationId={orderModalState.reservationId}
        initialPreorders={activePreorders}
        onClose={() => setOrderModalState((prev) => ({ ...prev, isOpen: false }))}
      />

      <CheckoutModal
        isOpen={Boolean(checkoutTableId)}
        tableId={checkoutTableId || 'T1'}
        onClose={() => setCheckoutTableId(null)}
      />

      <ToastContainer />
    </div>
  );
};

export default function App() {
  return (
    <RestaurantProvider>
      <AppShell />
    </RestaurantProvider>
  );
}
