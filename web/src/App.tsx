import { lazy, Suspense, useEffect } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import PublicLayout from './public/PublicLayout';
import Home from './public/pages/Home';
import NotFound from './public/pages/NotFound';

const BookingPage = lazy(() => import('./public/pages/BookingPage'));
const AppointmentPage = lazy(() => import('./public/pages/AppointmentPage'));
const StorePage = lazy(() => import('./public/pages/StorePage'));
const ProductPage = lazy(() => import('./public/pages/ProductPage'));
const CartPage = lazy(() => import('./public/pages/CartPage'));
const CheckoutPage = lazy(() => import('./public/pages/CheckoutPage'));
const OrderPage = lazy(() => import('./public/pages/OrderPage'));
const PrivacyPage = lazy(() => import('./public/pages/PrivacyPage'));
const AdminApp = lazy(() => import('./admin/AdminApp'));

function ScrollManager() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) {
      const el = document.getElementById(hash.slice(1));
      if (el) {
        setTimeout(() => el.scrollIntoView({ behavior: 'smooth' }), 60);
        return;
      }
    }
    window.scrollTo(0, 0);
  }, [pathname, hash]);
  return null;
}

export const PageFallback = () => (
  <div className="flex min-h-[60vh] items-center justify-center" role="status" aria-label="Carregando">
    <div className="h-px w-40 overflow-hidden bg-white/10">
      <div className="h-full w-1/3 animate-[sweep_1.2s_ease-in-out_infinite] bg-accent" />
    </div>
  </div>
);

export default function App() {
  return (
    <>
      <ScrollManager />
      <Suspense fallback={<PageFallback />}>
        <Routes>
          <Route path="/admin/*" element={<AdminApp />} />
          <Route element={<PublicLayout />}>
            <Route index element={<Home />} />
            <Route path="agendar" element={<BookingPage />} />
            <Route path="agendamento/:code" element={<AppointmentPage />} />
            <Route path="barber-shop" element={<StorePage store="barber" />} />
            <Route path="barber-shop/:slug" element={<ProductPage store="barber" />} />
            <Route path="shop" element={<StorePage store="shop" />} />
            <Route path="shop/:slug" element={<ProductPage store="shop" />} />
            <Route path="carrinho" element={<CartPage />} />
            <Route path="checkout" element={<CheckoutPage />} />
            <Route path="pedido/:code" element={<OrderPage />} />
            <Route path="privacidade" element={<PrivacyPage />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </Suspense>
    </>
  );
}
