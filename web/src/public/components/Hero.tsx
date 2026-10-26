import { useRef } from 'react';
import { motion, useScroll, useTransform } from 'motion/react';
import { ChevronDown } from 'lucide-react';
import { useFx } from '../../lib/motion';
import { useSiteData } from '../../lib/site';
import { SmartLink } from './Section';

export default function Hero({ start }: { start: boolean }) {
  const { content } = useSiteData();
  const h = content.hero;
  const fx = useFx();
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] });
  const bgY = useTransform(scrollYProgress, [0, 1], ['0%', fx.parallax ? `${18 * fx.k}%` : '0%']);
  const fade = useTransform(scrollYProgress, [0, 0.8], [1, fx.parallax ? 0.2 : 1]);
  const lines = h.title.split('\n').filter(Boolean);
  const go = start && !fx.reduced;
  const enter = (delay: number, y = 26) => (fx.reduced ? {} : { initial: { opacity: 0, y: y * fx.k }, animate: go ? { opacity: 1, y: 0 } : undefined, transition: { duration: 0.9, delay, ease: [0.22, 1, 0.36, 1] as const } });

  return (
    <section id="inicio" ref={ref} className="grain relative flex min-h-[100svh] items-end overflow-hidden bg-ink pb-20 pt-32 sm:items-center sm:pb-0">
      {/* fundo: vídeo, imagem ou composição gráfica (sem imagens genéricas) */}
      <motion.div className="absolute inset-0" style={{ y: bgY }} aria-hidden>
        {h.bgVideo ? (
          <video className="h-full w-full object-cover" src={h.bgVideo} poster={h.bgImage || undefined} autoPlay muted loop playsInline preload="metadata" />
        ) : h.bgImage ? (
          <img src={h.bgImage} alt="" className={`h-full w-full object-cover ${fx.reduced ? '' : 'cam-drift'}`} fetchPriority="high" />
        ) : (
          <div className="absolute inset-0">
            <div className="absolute inset-0" style={{ background: 'radial-gradient(70% 60% at 70% 20%, color-mix(in srgb, var(--color-glow) 16%, transparent), transparent 65%), radial-gradient(50% 50% at 10% 90%, rgba(255,255,255,.05), transparent 70%), linear-gradient(180deg,#0d0d0f,#070708)' }} />
            <div className="absolute inset-0 opacity-[0.07]" style={{ backgroundImage: 'repeating-linear-gradient(115deg, #fff 0 1px, transparent 1px 64px)' }} />
            <p className="font-display pointer-events-none absolute -right-6 top-1/2 -translate-y-1/2 select-none whitespace-nowrap text-[28vw] font-black uppercase leading-none text-transparent" style={{ WebkitTextStroke: '1px rgba(255,255,255,.06)' }}>
              {content.brand.name}
            </p>
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/55 to-ink/20" />
        <div className="absolute inset-0 bg-gradient-to-r from-ink/85 via-ink/30 to-transparent" />
      </motion.div>

      {/* feixe de luz cinematográfico */}
      {!fx.reduced && (
        <motion.div
          aria-hidden
          className="pointer-events-none absolute -top-1/3 left-1/4 h-[160%] w-40 rotate-[18deg] blur-3xl"
          style={{ background: 'linear-gradient(180deg, color-mix(in srgb, var(--color-glow) 28%, transparent), transparent 70%)' }}
          initial={{ opacity: 0 }}
          animate={go ? { opacity: [0, 0.9, 0.55] } : undefined}
          transition={{ duration: 2.4, ease: 'easeOut' }}
        />
      )}

      <motion.div style={{ opacity: fade }} className="relative mx-auto w-full max-w-7xl px-4 sm:px-6">
        <motion.p className="eyebrow flex items-center gap-3" {...enter(0.1, 12)}>
          <span className="h-px w-10 bg-accent" /> {h.eyebrow}
        </motion.p>
        <h1 className="font-display mt-6 max-w-5xl text-[3.4rem] font-black uppercase leading-[0.86] tracking-tight text-bone sm:text-8xl lg:text-[8.5rem]">
          {lines.map((l, i) => (
            <span key={i} className="block overflow-hidden pb-1">
              <motion.span
                className={`block ${i === lines.length - 1 ? 'text-metal' : ''}`}
                {...(fx.reduced ? {} : { initial: { y: '105%' }, animate: go ? { y: '0%' } : undefined, transition: { duration: 1.05, delay: 0.2 + i * 0.14, ease: [0.22, 1, 0.36, 1] } })}
              >
                {l}
              </motion.span>
            </span>
          ))}
        </h1>
        <motion.p className="mt-7 max-w-xl text-base leading-relaxed text-bone/75 sm:text-lg" {...enter(0.55)}>
          {h.description}
        </motion.p>
        <div className="mt-10 flex flex-col gap-3 sm:flex-row sm:gap-4">
          <motion.div {...enter(0.75, 16)}>
            <SmartLink href={h.primaryHref || '/agendar'} className="btn-razor w-full sm:w-auto">{h.primaryLabel}</SmartLink>
          </motion.div>
          <motion.div {...enter(0.88, 16)}>
            <SmartLink href={h.secondaryHref || '/#servicos'} className="btn-ghost w-full sm:w-auto">{h.secondaryLabel}</SmartLink>
          </motion.div>
        </div>
      </motion.div>

      <motion.a
        href="#sobre"
        aria-label="Rolar para a próxima seção"
        className="absolute bottom-6 left-1/2 hidden -translate-x-1/2 flex-col items-center gap-2 text-[0.62rem] uppercase tracking-[0.35em] text-ash [@media(min-width:640px)_and_(min-height:820px)]:flex"
        {...enter(1.2, 0)}
      >
        Role
        <ChevronDown className="size-4 animate-bounce text-accent" />
      </motion.a>
      {/* linhas de acabamento metálico */}
      <div aria-hidden className="absolute bottom-0 left-0 right-0 hairline" />
    </section>
  );
}
