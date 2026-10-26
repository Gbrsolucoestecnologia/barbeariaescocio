import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { Check, Clock } from 'lucide-react';
import { brl } from '../../lib/format';
import { Reveal, useFx } from '../../lib/motion';
import { useSiteData, type Service } from '../../lib/site';
import { ScissorsMark } from './Icons';
import { Container, SectionHeading } from './Section';

export function Price({ s, big = false }: { s: Pick<Service, 'price_cents' | 'promo_price_cents'>; big?: boolean }) {
  const promo = s.promo_price_cents != null && s.promo_price_cents < s.price_cents;
  return (
    <div className="flex items-baseline gap-3">
      {promo && <span className="text-sm text-smoke line-through">{brl(s.price_cents)}</span>}
      <span className={`font-display font-black text-bone ${big ? 'text-6xl' : 'text-4xl'}`}>{brl(promo ? s.promo_price_cents : s.price_cents)}</span>
    </div>
  );
}

function ServiceCard({ s, index, wide = false }: { s: Service; index: number; wide?: boolean }) {
  const fx = useFx();
  const featured = !!s.featured;
  return (
    <Reveal as="article" kind="up" delay={index * 0.1} className={`group relative flex flex-col overflow-hidden border bg-coal ${wide ? 'lg:flex-row' : ''} transition-colors duration-500 ${featured ? 'border-accent/50' : 'border-white/[0.08] hover:border-white/20'}`}>
      {featured && (
        <>
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px" style={{ background: 'linear-gradient(90deg, transparent, var(--color-accent), transparent)', boxShadow: '0 0 20px var(--color-glow)' }} />
          <span className="absolute right-4 top-4 z-10 border border-accent/60 bg-ink/70 px-3 py-1 text-[0.6rem] font-bold uppercase tracking-[0.25em] text-accent backdrop-blur">
            {s.kind === 'plano' ? 'Plano destaque' : 'Destaque'}
          </span>
        </>
      )}
      <div className={`relative aspect-[16/10] overflow-hidden bg-graphite ${wide ? 'lg:aspect-auto lg:min-h-[420px] lg:w-1/2' : ''}`}>
        {s.cover_url ? (
          <img src={s.cover_url} alt={s.name} loading="lazy" className={`h-full w-full object-cover ${fx.hover ? 'transition duration-700 ease-out group-hover:scale-[1.06]' : ''}`} />
        ) : (
          <div className="flex h-full items-center justify-center" style={{ background: 'radial-gradient(60% 80% at 50% 30%, color-mix(in srgb, var(--color-glow) 12%, transparent), transparent 70%)' }}>
            <ScissorsMark className="size-16 text-white/15" />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-coal to-transparent" />
      </div>
      <div className={`flex flex-1 flex-col p-6 sm:p-8 ${wide ? 'lg:p-12' : ''}`}>
        <p className="eyebrow">{s.kind === 'plano' ? 'Plano' : 'Serviço'}</p>
        <h3 className="font-display mt-2 text-3xl font-extrabold uppercase leading-none text-bone sm:text-4xl">{s.name}</h3>
        {s.description && <p className="mt-3 text-sm leading-relaxed text-ash">{s.description}</p>}
        {s.includes.length > 0 && (
          <ul className="mt-5 space-y-2">
            {s.includes.map((it) => (
              <li key={it} className="flex items-center gap-3 text-sm text-bone/85">
                <Check className="size-4 text-accent" /> {it}
              </li>
            ))}
          </ul>
        )}
        <div className="mt-auto pt-8">
          <div className="flex items-end justify-between gap-4">
            <motion.div whileInView={fx.reduced ? undefined : { textShadow: ['0 0 0px transparent', '0 0 22px color-mix(in srgb, var(--color-glow) 55%, transparent)', '0 0 0px transparent'] }} viewport={{ once: true }} transition={{ duration: 1.8, delay: 0.4 }}>
              <Price s={s} />
            </motion.div>
            <span className="flex items-center gap-1.5 pb-1.5 text-xs text-ash"><Clock className="size-3.5" /> {s.duration_min} min</span>
          </div>
          {s.availability_note && <p className="mt-2 text-xs text-smoke">{s.availability_note}</p>}
          <motion.div whileTap={{ scale: 0.97 }} className="mt-6">
            <Link to={`/agendar?servico=${s.id}`} className={featured ? 'btn-razor w-full' : 'btn-ghost w-full'}>
              {s.kind === 'plano' ? 'Agendar este plano' : 'Agendar este serviço'}
            </Link>
          </motion.div>
        </div>
      </div>
    </Reveal>
  );
}

export default function Services() {
  const { services, content } = useSiteData();
  const sorted = [...services].sort((a, b) => Number(b.featured) - Number(a.featured));
  return (
    <section id="servicos" className="relative border-t border-white/[0.05] bg-[#0c0c0d] py-24 sm:py-36">
      <Container>
        <SectionHeading eyebrow={content.sections.servicesEyebrow} title={content.sections.servicesTitle} subtitle={content.sections.servicesSubtitle} />
        {sorted.length === 0 ? (
          <p className="text-ash">Nossos serviços serão publicados em breve.</p>
        ) : (
          <div className={`grid gap-6 ${sorted.length === 1 ? '' : sorted.length === 2 ? 'md:grid-cols-2' : 'md:grid-cols-2 lg:grid-cols-3'}`}>
            {sorted.map((s, i) => <ServiceCard key={s.id} s={s} index={i} wide={sorted.length === 1} />)}
          </div>
        )}
      </Container>
    </section>
  );
}
