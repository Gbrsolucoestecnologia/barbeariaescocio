import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion } from 'motion/react';
import { Loader2, Search } from 'lucide-react';
import { api, qs } from '../../lib/api';
import { useFx } from '../../lib/motion';
import { useSiteData, type ProductCard as P } from '../../lib/site';
import ProductCard from '../components/ProductCard';
import { Container, SectionHeading } from '../components/Section';

export default function StorePage({ store }: { store: 'barber' | 'shop' }) {
  const { content } = useSiteData();
  const fx = useFx();
  const s = content.sections;
  const [params, setParams] = useSearchParams();
  const category = params.get('categoria') ?? '';
  const sort = params.get('ordem') ?? '';
  const page = Number(params.get('pagina')) || 1;
  const [q, setQ] = useState(params.get('busca') ?? '');
  const [cats, setCats] = useState<{ id: number; name: string; slug: string; count: number }[]>([]);
  const [data, setData] = useState<{ items: P[]; total: number; pages: number } | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get(`/api/public/store/${store}/categories`).then(setCats).catch(() => setCats([]));
  }, [store]);

  useEffect(() => {
    setData(null);
    api.get(`/api/public/store/${store}/products${qs({ category, sort, page, q: params.get('busca') })}`).then(setData).catch((e) => setError(e.message));
  }, [store, category, sort, page, params]);

  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    if (k !== 'pagina') next.delete('pagina');
    setParams(next);
  };

  const technical = store === 'barber';
  return (
    <section className="min-h-screen pb-24 pt-32 sm:pt-40">
      <Container>
        <SectionHeading eyebrow={technical ? s.barberEyebrow : s.shopEyebrow} title={technical ? s.barberTitle : s.shopTitle} subtitle={technical ? s.barberSubtitle : s.shopSubtitle} />
        <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4" role="tablist" aria-label="Categorias">
            {[{ slug: '', name: 'Todos', count: -1 }, ...cats.filter((c) => c.count > 0)].map((c) => (
              <button key={c.slug} role="tab" aria-selected={category === c.slug} onClick={() => set('categoria', c.slug)}
                className={`shrink-0 border px-4 py-2 text-[0.68rem] font-semibold uppercase tracking-[0.18em] transition ${category === c.slug ? 'border-accent bg-accent text-white' : 'border-white/15 text-ash hover:border-white/40 hover:text-bone'}`}>
                {c.name}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <form className="relative flex-1" onSubmit={(e) => { e.preventDefault(); set('busca', q.trim()); }}>
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-smoke" />
              <input aria-label="Buscar produtos" placeholder="Buscar" value={q} onChange={(e) => setQ(e.target.value)} className="public-input !py-2.5 !pl-9" />
            </form>
            <select aria-label="Ordenar" value={sort} onChange={(e) => set('ordem', e.target.value)} className="public-input !w-auto !py-2.5">
              <option value="">Destaques</option>
              <option value="recentes">Novidades</option>
              <option value="menor">Menor preço</option>
              <option value="maior">Maior preço</option>
            </select>
          </div>
        </div>

        {error && <p className="text-danger">{error}</p>}
        {!data && !error && <div className="flex h-64 items-center justify-center text-ash"><Loader2 className="size-6 animate-spin" /></div>}
        {data && data.items.length === 0 && (
          <div className="border border-dashed border-white/10 p-12 text-center text-ash">
            {params.get('busca') || category ? 'Nenhum produto encontrado com esses filtros.' : 'Produtos em breve. Fique de olho!'}
          </div>
        )}
        {data && data.items.length > 0 && (
          <motion.ul key={category + sort + page} initial={fx.reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }} className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
              {data.items.map((p, i) => (
                <motion.li key={p.id} initial={fx.reduced ? false : { opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04, duration: 0.5 }}>
                  <ProductCard p={p} variant={technical ? 'technical' : 'fashion'} />
                </motion.li>
              ))}
            </motion.ul>
        )}
        {data && data.pages > 1 && (
          <nav className="mt-12 flex justify-center gap-2" aria-label="Paginação">
            {Array.from({ length: data.pages }, (_, i) => i + 1).map((n) => (
              <button key={n} aria-current={n === page ? 'page' : undefined} onClick={() => set('pagina', String(n))} className={`size-10 border text-sm ${n === page ? 'border-accent text-accent' : 'border-white/10 text-ash hover:border-white/40'}`}>{n}</button>
            ))}
          </nav>
        )}
      </Container>
    </section>
  );
}
