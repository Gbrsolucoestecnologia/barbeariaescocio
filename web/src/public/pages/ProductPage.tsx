import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Loader2, Minus, Plus, ShoppingBag } from 'lucide-react';
import { api } from '../../lib/api';
import { useCart } from '../../lib/cart';
import { brl, waLink } from '../../lib/format';
import { useFx } from '../../lib/motion';
import { useSiteData, type ProductCard as PC } from '../../lib/site';
import { useToast } from '../../lib/toast';
import { ScissorsMark, WhatsAppIcon } from '../components/Icons';
import ProductCard, { storePath } from '../components/ProductCard';
import { Container } from '../components/Section';
import NotFound from './NotFound';

interface Product {
  id: number; store: 'barber' | 'shop'; name: string; sku: string; description: string; additional_info: string; brand: string; material: string;
  size: string; color: string; category_name: string | null; category_slug: string | null; price_cents: number; final_price_cents: number; on_sale: boolean;
  stock: number; images: string[]; variants: { id: number; name: string; size: string; color: string; price_cents: number | null; stock: number }[]; related: PC[];
}

export default function ProductPage({ store }: { store: 'barber' | 'shop' }) {
  const { slug = '' } = useParams();
  const { content, store: storeCfg } = useSiteData();
  const { add } = useCart();
  const toast = useToast();
  const fx = useFx();
  const [p, setP] = useState<Product | null>(null);
  const [missing, setMissing] = useState(false);
  const [img, setImg] = useState(0);
  const [variantId, setVariantId] = useState<number | null>(null);
  const [qty, setQty] = useState(1);
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);

  useEffect(() => {
    setP(null);
    setImg(0);
    setVariantId(null);
    setQty(1);
    api.get<Product>(`/api/public/store/${store}/products/${encodeURIComponent(slug)}`).then((d) => {
      setP(d);
      document.title = `${d.name} — ${content.brand.name}`;
    }).catch(() => setMissing(true));
  }, [store, slug, content.brand.name]);

  if (missing) return <NotFound />;
  if (!p) return <div className="flex min-h-screen items-center justify-center text-ash"><Loader2 className="size-6 animate-spin" /></div>;

  const variant = p.variants.find((v) => v.id === variantId) ?? null;
  const needsVariant = p.variants.length > 0;
  const stock = variant ? variant.stock : needsVariant ? 0 : p.stock;
  const price = variant?.price_cents ?? p.final_price_cents;


  const addToCart = async () => {
    if (needsVariant && !variant) return toast('error', 'Selecione uma opção.');
    setAdding(true);
    try {
      await add(p.id, variant?.id ?? null, qty);
      setAdded(true);
      setTimeout(() => setAdded(false), 1800);
      toast('ok', 'Produto adicionado ao carrinho.');
    } catch (e: any) {
      toast('error', e.message);
    } finally {
      setAdding(false);
    }
  };

  const specs = [['Marca', p.brand], ['Material', p.material], ['Tamanho', p.size], ['Cor', p.color], ['Código', p.sku]].filter(([, v]) => v);

  return (
    <section className="min-h-screen pb-24 pt-28 sm:pt-36">
      <Container>
        <nav className="mb-8 text-xs uppercase tracking-[0.18em] text-smoke" aria-label="Trilha">
          <Link to={storePath(store)} className="hover:text-accent">{store === 'barber' ? 'Barber Shop' : 'Shop'}</Link>
          {p.category_name && <> / <Link to={`${storePath(store)}?categoria=${p.category_slug}`} className="hover:text-accent">{p.category_name}</Link></>}
        </nav>
        <div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
          {/* galeria com miniaturas */}
          <div>
            <div className={`relative overflow-hidden ${store === 'shop' ? 'aspect-[4/5] bg-graphite' : 'aspect-square border border-white/[0.08] bg-[#141416]'}`}>
              <AnimatePresence mode="wait" initial={false}>
                {p.images.length ? (
                  <motion.img
                    key={img}
                    src={p.images[img]}
                    alt={`${p.name} — imagem ${img + 1}`}
                    initial={fx.reduced ? false : { opacity: 0, scale: 1.03 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.4 }}
                    className={`absolute inset-0 h-full w-full ${store === 'shop' ? 'object-cover' : 'object-contain p-8'}`}
                  />
                ) : (
                  <div className="flex h-full items-center justify-center"><ScissorsMark className="size-20 text-white/10" /></div>
                )}
              </AnimatePresence>
            </div>
            {p.images.length > 1 && (
              <ul className="no-scrollbar mt-3 flex gap-2 overflow-x-auto">
                {p.images.map((src, i) => (
                  <li key={src + i} className="shrink-0">
                    <button onClick={() => setImg(i)} aria-label={`Ver imagem ${i + 1}`} aria-pressed={img === i} className={`block size-20 overflow-hidden border transition ${img === i ? 'border-accent' : 'border-white/10 opacity-60 hover:opacity-100'}`}>
                      <img src={src} alt="" className="h-full w-full object-cover" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <p className="eyebrow">{p.brand || p.category_name}</p>
            <h1 className="font-display mt-3 text-5xl font-black uppercase leading-[0.95] sm:text-6xl">{p.name}</h1>
            <p className="mt-6 flex items-baseline gap-3">
              {variant?.price_cents == null && p.on_sale && <span className="text-lg text-smoke line-through">{brl(p.price_cents)}</span>}
              <span className="font-display text-5xl font-black text-accent">{brl(price)}</span>
            </p>

            {needsVariant && (
              <fieldset className="mt-8">
                <legend className="mb-3 text-xs uppercase tracking-[0.2em] text-ash">Opções</legend>
                <div className="flex flex-wrap gap-2">
                  {p.variants.map((v) => (
                    <button key={v.id} disabled={v.stock <= 0} onClick={() => { setVariantId(v.id); setQty(1); }} aria-pressed={variantId === v.id}
                      className={`min-w-14 border px-4 py-2.5 text-sm transition disabled:cursor-not-allowed disabled:opacity-30 disabled:line-through ${variantId === v.id ? 'border-accent bg-accent text-white' : 'border-white/15 hover:border-white/50'}`}>
                      {v.name}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <div className="flex items-center border border-white/15">
                <button aria-label="Diminuir quantidade" className="p-3 text-ash hover:text-bone disabled:opacity-30" disabled={qty <= 1} onClick={() => setQty((q) => q - 1)}><Minus className="size-4" /></button>
                <span className="w-10 text-center tabular-nums" aria-live="polite">{qty}</span>
                <button aria-label="Aumentar quantidade" className="p-3 text-ash hover:text-bone disabled:opacity-30" disabled={qty >= stock} onClick={() => setQty((q) => q + 1)}><Plus className="size-4" /></button>
              </div>
              <motion.button whileTap={{ scale: 0.96 }} onClick={addToCart} disabled={adding || (!needsVariant && stock <= 0) || (variant !== null && stock <= 0)} className="btn-razor flex-1 sm:flex-none">
                {adding ? <Loader2 className="size-4 animate-spin" /> : added ? <Check className="size-4" /> : <ShoppingBag className="size-4" />}
                {!needsVariant && stock <= 0 ? 'Esgotado' : added ? 'Adicionado' : 'Comprar'}
              </motion.button>
              {storeCfg.whatsappSalesEnabled && content.contact.whatsapp && (
                <a href={waLink(content.contact.whatsapp, `Olá! Tenho interesse no produto "${p.name}"${variant ? ` (${variant.name})` : ''} — ${window.location.href}`)} target="_blank" rel="noopener noreferrer" className="btn-ghost">
                  <WhatsAppIcon className="size-4" /> Comprar pelo WhatsApp
                </a>
              )}
            </div>
            {(variant || !needsVariant) && stock > 0 && stock <= 5 && <p className="mt-3 text-xs text-warn">Últimas {stock} unidade(s).</p>}

            {p.description && <div className="mt-10 whitespace-pre-line leading-relaxed text-bone/80">{p.description}</div>}
            {specs.length > 0 && (
              <dl className="mt-8 divide-y divide-white/[0.06] border-y border-white/[0.06] text-sm">
                {specs.map(([k, v]) => <div key={k} className="flex justify-between py-3"><dt className="text-ash">{k}</dt><dd>{v}</dd></div>)}
              </dl>
            )}
            {p.additional_info && <p className="mt-6 whitespace-pre-line text-sm text-ash">{p.additional_info}</p>}
          </div>
        </div>

        {p.related.length > 0 && (
          <div className="mt-24">
            <h2 className="font-display mb-8 text-3xl font-black uppercase">Você também pode gostar</h2>
            <ul className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
              {p.related.map((r) => <li key={r.id}><ProductCard p={r} variant={store === 'barber' ? 'technical' : 'fashion'} /></li>)}
            </ul>
          </div>
        )}
      </Container>
    </section>
  );
}
