import { useRef } from 'react';
import { motion, useScroll, useTransform } from 'motion/react';
import { Reveal, useFx } from '../../lib/motion';
import { useSiteData } from '../../lib/site';
import { InstagramIcon, RazorLine, ScissorsMark } from './Icons';
import { Container, SectionHeading } from './Section';

function ParallaxImage({ src, className, speed = 1 }: { src: string; className?: string; speed?: number }) {
  const fx = useFx();
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const y = useTransform(scrollYProgress, [0, 1], fx.parallax ? [`${-6 * speed * fx.k}%`, `${6 * speed * fx.k}%`] : ['0%', '0%']);
  return (
    <div ref={ref} className={`overflow-hidden bg-graphite ${className}`}>
      <motion.img src={src} alt="" loading="lazy" style={{ y, scale: fx.parallax ? 1.15 : 1 }} className="h-full w-full object-cover" />
    </div>
  );
}

export default function About() {
  const { content, professionals } = useSiteData();
  const a = content.about;
  const photos = a.photos.filter(Boolean);

  return (
    <section id="sobre" className="relative overflow-hidden py-24 sm:py-36">
      <ScissorsMark className="pointer-events-none absolute -right-10 top-24 size-72 text-white/[0.03]" />
      <Container>
        <div className="grid gap-14 lg:grid-cols-12 lg:gap-20">
          <div className="lg:col-span-6">
            <SectionHeading eyebrow={a.eyebrow} title={a.title} />
            <Reveal kind="up" delay={0.1}>
              <p className="whitespace-pre-line text-lg leading-relaxed text-bone/80">{a.history}</p>
            </Reveal>
            <Reveal kind="up" delay={0.2}>
              <p className="mt-6 whitespace-pre-line leading-relaxed text-ash">{a.experience}</p>
            </Reveal>
            <ul className="mt-12 grid gap-px overflow-hidden border border-white/[0.07] bg-white/[0.07] sm:grid-cols-3">
              {a.differentials.map((d, i) => (
                <Reveal as="li" key={i} kind="up" delay={0.1 + i * 0.1} className="bg-ink p-6">
                  <span className="font-display text-sm font-bold text-accent">0{i + 1}</span>
                  <h3 className="font-display mt-3 text-xl font-extrabold uppercase leading-tight text-bone">{d.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-ash">{d.text}</p>
                </Reveal>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-6">
            {photos.length > 0 ? (
              <div className="grid grid-cols-6 gap-3 sm:gap-4">
                {photos.slice(0, 4).map((src, i) => (
                  <Reveal
                    key={src + i}
                    kind={i % 2 ? 'right' : 'left'}
                    delay={i * 0.12}
                    className={i === 0 ? 'col-span-6 sm:col-span-4' : i === 1 ? 'col-span-3 sm:col-span-2 sm:mt-24' : 'col-span-3'}
                  >
                    <ParallaxImage src={src} speed={i % 2 ? 1.4 : 1} className={i === 0 ? 'aspect-[4/5]' : 'aspect-[3/4]'} />
                  </Reveal>
                ))}
              </div>
            ) : (
              <Reveal kind="zoom" className="relative flex aspect-[4/5] items-center justify-center overflow-hidden border border-white/10 bg-coal">
                <div className="absolute inset-0" style={{ background: 'radial-gradient(60% 50% at 50% 40%, color-mix(in srgb, var(--color-glow) 14%, transparent), transparent 70%)' }} />
                <div className="relative text-center">
                  <ScissorsMark className="mx-auto size-16 text-accent" />
                  <p className="font-display mt-6 text-5xl font-black uppercase text-bone">{content.brand.name}</p>
                  <RazorLine className="mx-auto mt-4 h-4 w-40 text-accent" />
                  <p className="mt-4 font-serif text-xl italic text-ash">{content.brand.tagline}</p>
                </div>
              </Reveal>
            )}
          </div>
        </div>

        {professionals.length > 0 && (
          <div id="equipe" className="mt-28">
            <SectionHeading eyebrow="Equipe" title={content.sections.teamTitle} />
            <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {professionals.map((p, i) => (
                <Reveal as="li" key={p.id} kind="up" delay={i * 0.1} className="group">
                  <div className="relative aspect-[4/5] overflow-hidden bg-coal">
                    {p.photo_url ? (
                      <img src={p.photo_url} alt={p.name} loading="lazy" className="h-full w-full object-cover grayscale transition duration-700 group-hover:scale-105 group-hover:grayscale-0" />
                    ) : (
                      <div className="font-display flex h-full items-center justify-center text-8xl font-black text-white/10">{p.name.slice(0, 1)}</div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-ink via-transparent" />
                    <div className="absolute bottom-0 p-6">
                      <p className="eyebrow">{p.title}</p>
                      <h3 className="font-display mt-1 text-3xl font-extrabold uppercase text-bone">{p.name}</h3>
                    </div>
                  </div>
                  {p.bio && <p className="mt-4 text-sm leading-relaxed text-ash">{p.bio}</p>}
                  {p.instagram && (
                    <a href={p.instagram.startsWith('http') ? p.instagram : `https://instagram.com/${p.instagram.replace('@', '')}`} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-2 text-xs text-ash hover:text-accent">
                      <InstagramIcon className="size-3.5" /> {p.instagram.replace(/^https?:\/\/(www\.)?instagram\.com\//, '@')}
                    </a>
                  )}
                </Reveal>
              ))}
            </ul>
          </div>
        )}
      </Container>
    </section>
  );
}
