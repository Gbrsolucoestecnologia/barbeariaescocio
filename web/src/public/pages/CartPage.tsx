import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Loader2, Minus, Plus, Trash2 } from 'lucide-react';
import { useCart } from '../../lib/cart';
import { brl } from '../../lib/format';
import { useToast } from '../../lib/toast';
import { storePath } from '../components/ProductCard';
import { Container } from '../components/Section';

export function Totals({ t }: { t: { subtotal_cents: number; discount_cents: number; shipping_cents: number; total_cents: number } }) {
  return (
    <dl className="space-y-2 text-sm">
      <div className="flex justify-between"><dt className="text-ash">Subtotal</dt><dd>{brl(t.subtotal_cents)}</dd></div>
      {t.discount_cents > 0 && <div className="flex justify-between text-ok"><dt>Descontos</dt><dd>− {brl(t.discount_cents)}</dd></div>}
      <div className="flex justify-between"><dt className="text-ash">Entrega</dt><dd>{t.shipping_cents ? brl(t.shipping_cents) : '—'}</dd></div>
      <div className="flex justify-between border-t border-white/10 pt-3 text-base"><dt className="font-semibold">Total</dt><dd className="font-display text-3xl font-black text-accent">{brl(t.total_cents)}</dd></div>
    </dl>
  );
}

export default function CartPage() {
  const { cart, update, remove } = useCart();
  const toast = useToast();
  const run = (p: Promise<unknown>) => p.catch((e) => toast('error', e.message));

  return (
    <section className="min-h-screen pb-24 pt-32 sm:pt-40">
      <Container className="max-w-5xl">
        <h1 className="font-display text-5xl font-black uppercase sm:text-6xl">Carrinho</h1>
        {!cart && <div className="mt-10 flex justify-center text-ash"><Loader2 className="size-6 animate-spin" /></div>}
        {cart && cart.items.length === 0 && (
          <div className="mt-10 border border-dashed border-white/10 p-12 text-center">
            <p className="text-ash">Seu carrinho está vazio.</p>
            <div className="mt-6 flex justify-center gap-3">
              <Link to="/barber-shop" className="btn-ghost">Barber Shop</Link>
              <Link to="/shop" className="btn-ghost">Shop</Link>
            </div>
          </div>
        )}
        {cart && cart.items.length > 0 && (
          <div className="mt-10 grid gap-10 lg:grid-cols-3">
            <ul className="divide-y divide-white/[0.06] border-y border-white/[0.06] lg:col-span-2">
              <AnimatePresence initial={false}>
                {cart.items.map((it) => (
                  <motion.li key={it.id} layout exit={{ opacity: 0, x: -30, height: 0 }} className="flex gap-4 py-5">
                    <Link to={`${storePath(it.store)}/${it.slug}`} className="size-24 shrink-0 overflow-hidden bg-graphite">
                      {it.image && <img src={it.image} alt="" className="h-full w-full object-cover" />}
                    </Link>
                    <div className="flex flex-1 flex-col">
                      <div className="flex justify-between gap-4">
                        <div>
                          <Link to={`${storePath(it.store)}/${it.slug}`} className="font-semibold hover:text-accent">{it.name}</Link>
                          {it.variant_name && <p className="text-xs text-ash">{it.variant_name}</p>}
                          <p className="text-[0.62rem] uppercase tracking-widest text-smoke">{it.store === 'barber' ? 'Barber Shop' : 'Shop'}</p>
                        </div>
                        <p className="text-right">
                          {it.unit_list_cents > it.unit_price_cents && <span className="block text-xs text-smoke line-through">{brl(it.unit_list_cents * it.qty)}</span>}
                          <span className="font-semibold">{brl(it.unit_price_cents * it.qty)}</span>
                        </p>
                      </div>
                      {!it.available && <p className="mt-1 text-xs text-danger">Estoque insuficiente ({it.stock} disponível).</p>}
                      <div className="mt-auto flex items-center justify-between pt-3">
                        <div className="flex items-center border border-white/15">
                          <button aria-label="Diminuir" disabled={it.qty <= 1} onClick={() => run(update(it.id, it.qty - 1))} className="p-2 text-ash hover:text-bone disabled:opacity-30"><Minus className="size-3.5" /></button>
                          <span className="w-8 text-center text-sm tabular-nums">{it.qty}</span>
                          <button aria-label="Aumentar" disabled={it.qty >= it.stock} onClick={() => run(update(it.id, it.qty + 1))} className="p-2 text-ash hover:text-bone disabled:opacity-30"><Plus className="size-3.5" /></button>
                        </div>
                        <button onClick={() => run(remove(it.id))} className="flex items-center gap-1 text-xs text-ash hover:text-danger"><Trash2 className="size-3.5" /> Remover</button>
                      </div>
                    </div>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
            <aside className="h-fit border border-white/10 bg-coal p-6">
              <Totals t={cart.totals} />
              <p className="mt-2 text-xs text-smoke">Entrega calculada na finalização.</p>
              <Link to="/checkout" aria-disabled={cart.items.some((i) => !i.available)} className={`btn-razor mt-6 w-full ${cart.items.some((i) => !i.available) ? 'pointer-events-none opacity-50' : ''}`}>Finalizar pedido</Link>
            </aside>
          </div>
        )}
      </Container>
    </section>
  );
}
