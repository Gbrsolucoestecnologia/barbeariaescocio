import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Reveal } from '../../lib/motion';
import { useSiteData } from '../../lib/site';
import ProductCard, { storePath } from './ProductCard';
import { Container, SectionHeading } from './Section';

export default function StoreTeaser({ store }: { store: 'barber' | 'shop' }) {
  const { products, content } = useSiteData();
  const s = content.sections;
  const items = products[store].slice(0, store === 'barber' ? 4 : 4);
  const technical = store === 'barber';
  const banner = technical ? s.barberBanner : s.shopBanner;

  return (
    <section id={technical ? 'barber-shop' : 'shop'} className={`relative overflow-hidden py-24 sm:py-36 ${technical ? 'border-y border-white/[0.05] bg-[#0c0c0d]' : ''}`}>
      {technical && <div aria-hidden className="absolute inset-0 opacity-[0.035]" style={{ backgroundImage: 'linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)', backgroundSize: '48px 48px' }} />}
      <Container className="relative">
        <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
          <SectionHeading
            eyebrow={technical ? s.barberEyebrow : s.shopEyebrow}
            title={technical ? s.barberTitle : s.shopTitle}
            subtitle={technical ? s.barberSubtitle : s.shopSubtitle}
          />
          <Reveal kind="fade" className="mb-12 sm:mb-16">
            <Link to={storePath(store)} className="btn-ghost whitespace-nowrap">
              {technical ? 'Ver Barber Shop' : 'Ver Shop'} <ArrowRight className="size-4" />
            </Link>
          </Reveal>
        </div>
        {banner && (
          <Reveal kind="mask" className="mb-10 overflow-hidden">
            <img src={banner} alt="" loading="lazy" className="aspect-[21/7] w-full object-cover" />
          </Reveal>
        )}
        {items.length === 0 ? (
          <Reveal kind="fade" className="border border-dashed border-white/10 p-10 text-center text-ash">
            Produtos em breve. Fique de olho!
          </Reveal>
        ) : (
          <ul className={`grid grid-cols-2 gap-4 sm:gap-6 ${technical ? 'lg:grid-cols-4' : 'lg:grid-cols-4'}`}>
            {items.map((p, i) => (
              <Reveal as="li" key={p.id} kind={technical ? 'up' : 'zoom'} delay={i * 0.08}>
                <ProductCard p={p} variant={technical ? 'technical' : 'fashion'} />
              </Reveal>
            ))}
          </ul>
        )}
      </Container>
    </section>
  );
}
