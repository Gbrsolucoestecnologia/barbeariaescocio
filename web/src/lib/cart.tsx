import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from './api';

export interface CartItem {
  id: number; product_id: number; variant_id: number | null; qty: number; name: string; slug: string; store: 'barber' | 'shop';
  variant_name: string | null; image: string | null; unit_list_cents: number; unit_price_cents: number; stock: number; available: boolean;
}
export interface Cart {
  items: CartItem[];
  totals: { subtotal_cents: number; discount_cents: number; shipping_cents: number; total_cents: number; count: number };
}

interface CartCtx {
  cart: Cart | null;
  bump: number; // muda a cada adição (anima o ícone do carrinho)
  refresh: (delivery?: string) => Promise<void>;
  add: (productId: number, variantId: number | null, qty: number) => Promise<void>;
  update: (itemId: number, qty: number) => Promise<void>;
  remove: (itemId: number) => Promise<void>;
}

const Ctx = createContext<CartCtx>(null as any);

export function CartProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<Cart | null>(null);
  const [bump, setBump] = useState(0);
  const refresh = useCallback(async (delivery?: string) => setCart(await api.get<Cart>(`/api/public/cart${delivery ? `?delivery=${delivery}` : ''}`)), []);
  const add = useCallback(async (product_id: number, variant_id: number | null, qty: number) => {
    setCart(await api.post<Cart>('/api/public/cart/items', { product_id, variant_id, qty }));
    setBump((b) => b + 1);
  }, []);
  const update = useCallback(async (id: number, qty: number) => setCart(await api.patch<Cart>(`/api/public/cart/items/${id}`, { qty })), []);
  const remove = useCallback(async (id: number) => setCart(await api.del<Cart>(`/api/public/cart/items/${id}`)), []);
  useEffect(() => {
    refresh().catch(() => setCart({ items: [], totals: { subtotal_cents: 0, discount_cents: 0, shipping_cents: 0, total_cents: 0, count: 0 } }));
  }, [refresh]);
  return <Ctx.Provider value={useMemo(() => ({ cart, bump, refresh, add, update, remove }), [cart, bump, refresh, add, update, remove])}>{children}</Ctx.Provider>;
}

export const useCart = () => useContext(Ctx);
