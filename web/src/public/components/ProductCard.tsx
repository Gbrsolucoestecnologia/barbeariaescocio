import { Link } from 'react-router-dom';
import { brl } from '../../lib/format';
import { useFx } from '../../lib/motion';
import type { ProductCard as P } from '../../lib/site';
import { ScissorsMark } from './Icons';

export const storePath = (store: 'barber' | 'shop') => (store === 'barber' ? '/barber-shop' : '/shop');

/** Cartão de produto. "technical" = estética de equipamento (Barber Shop); "fashion" = moda urbana (Shop). */
export default function ProductCard({ p, variant }: { p: P; variant: 'technical' | 'fashion' }) {
  const fx = useFx();
  const hover = fx.hover;
  const second = p.images[1];
  return (
    <Link
      to={`${storePath(p.store)}/${p.slug}`}
      className={`group block ${variant === 'technical' ? 'border border-white/[0.08] bg-coal p-3 transition duration-500 hover:-translate-y-1 hover:border-accent/40 hover:shadow-[0_24px_50px_-30px_var(--color-glow)]' : ''}`}
    >
      <div className={`relative overflow-hidden ${variant === 'fashion' ? 'aspect-[3/4] bg-graphite' : 'aspect-square bg-[#141416]'}`}>
        {p.images[0] ? (
          <>
            <img src={p.images[0]} alt={p.name} loading="lazy" className={`absolute inset-0 h-full w-full ${variant === 'technical' ? 'object-contain p-4' : 'object-cover'} ${hover ? 'transition duration-700 group-hover:scale-105' : ''} ${second && hover ? 'group-hover:opacity-0' : ''}`} />
            {second && hover && <img src={second} alt="" loading="lazy" className={`absolute inset-0 h-full w-full opacity-0 transition duration-700 group-hover:opacity-100 ${variant === 'technical' ? 'object-contain p-4' : 'object-cover'}`} />}
          </>
        ) : (
          <div className="flex h-full items-center justify-center"><ScissorsMark className="size-12 text-white/10" /></div>
        )}
        {p.on_sale && <span className="absolute left-3 top-3 bg-accent px-2 py-1 text-[0.6rem] font-bold uppercase tracking-widest text-white">Oferta</span>}
        {!p.in_stock && <span className="absolute inset-x-0 bottom-0 bg-black/70 py-2 text-center text-[0.65rem] font-semibold uppercase tracking-widest text-ash">Esgotado</span>}
      </div>
      <div className={variant === 'technical' ? 'px-1 pb-1 pt-4' : 'pt-4'}>
        <p className="text-[0.62rem] font-semibold uppercase tracking-[0.25em] text-smoke">{p.brand || p.category_name}</p>
        <h3 className={`mt-1 line-clamp-2 text-bone ${variant === 'technical' ? 'font-semibold' : 'font-display text-xl font-bold uppercase'}`}>{p.name}</h3>
        <p className="mt-2 flex items-baseline gap-2">
          {p.on_sale && <span className="text-xs text-smoke line-through">{brl(p.price_cents)}</span>}
          <span className="font-semibold text-accent">{brl(p.final_price_cents)}</span>
        </p>
      </div>
    </Link>
  );
}
