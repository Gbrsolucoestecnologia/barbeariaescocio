import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useKeyedLogo } from '../../lib/logo';
import type { Animations } from '../../lib/site';

const KEY = 'eb_intro_seen';

export function shouldShowIntro(a: Animations, pathname: string) {
  if (!a.introEnabled || pathname !== '/') return false;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  if (new URLSearchParams(window.location.search).get('intro') === '1') return true; // pré-visualização pelo painel
  if (a.introFrequency === 'session') {
    try {
      if (sessionStorage.getItem(KEY)) return false;
    } catch {
      /* armazenamento indisponível: exibe normalmente */
    }
  }
  return true;
}

/**
 * Abertura cinematográfica: preto profundo → reflexo de navalha → partículas → logomarca em silhueta
 * revelada com brilho metálico → nome e frase → dissolução para a landing page.
 * Usa SOMENTE a logomarca cadastrada no painel; sem logo, apresenta o nome tipográfico.
 */
export default function Intro({ name, logoUrl, phrase, durationMs, onDone }: { name: string; logoUrl: string; phrase: string; durationMs: number; onDone: () => void }) {
  const reduced = useReducedMotion();
  const [visible, setVisible] = useState(true);
  const [logoOk, setLogoOk] = useState(Boolean(logoUrl));
  const keyed = useKeyedLogo(logoUrl || undefined); // versão com fundo transparente
  const finished = useRef(false);
  const doneOnce = useRef(false);
  const onDoneRef = useRef(() => {
    if (doneOnce.current) return;
    doneOnce.current = true;
    onDone();
  });
  const total = Math.min(4000, Math.max(1500, durationMs));
  const s = total / 2600; // escala de tempo

  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    try {
      sessionStorage.setItem(KEY, '1');
    } catch {
      /* ignore */
    }
    setVisible(false);
    // Garantia: libera o site mesmo se a animação de saída não terminar (aba em segundo plano, erro de renderização)
    setTimeout(() => {
      document.body.style.overflow = '';
      onDoneRef.current();
    }, 1200);
  };

  useEffect(() => {
    const t = setTimeout(finish, reduced ? 300 : total);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && finish();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const particles = useMemo(
    () => Array.from({ length: 22 }, (_, i) => ({
      left: `${(i * 47) % 100}%`, top: `${20 + ((i * 31) % 65)}%`, size: 1 + (i % 3), delay: (i % 7) * 0.35, dur: 4 + (i % 5), dx: `${((i % 5) - 2) * 8}px`,
    })),
    [],
  );

  return (
    <AnimatePresence onExitComplete={() => { document.body.style.overflow = ''; onDoneRef.current(); }}>
      {visible && (
        <motion.div
          key="intro"
          role="dialog"
          aria-label={`Abertura ${name}`}
          className="fixed inset-0 z-[90] flex items-center justify-center overflow-hidden bg-[#050505]"
          exit={{ opacity: 0, scale: 1.04, filter: 'blur(6px)' }}
          transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
        >
          {/* luz suave surgindo */}
          <motion.div
            className="absolute inset-0"
            style={{ background: 'radial-gradient(60% 50% at 50% 45%, color-mix(in srgb, var(--color-glow) 22%, transparent), transparent 70%)' }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 1.2 * s, ease: 'easeOut' }}
          />
          {/* reflexo de navalha */}
          <motion.div
            className="absolute left-0 top-1/2 h-[2px] w-[160%] -translate-y-1/2"
            style={{ background: 'linear-gradient(90deg, transparent, color-mix(in srgb, var(--color-glow) 0%, transparent) 25%, var(--color-glow) 44%, #fff 50%, var(--color-glow) 56%, transparent 75%)', boxShadow: '0 0 28px 3px var(--color-glow)' }}
            /* mesmo ângulo do feixe vermelho da logomarca (diagonal ascendente) */
            initial={{ x: '-110%', rotate: -38, opacity: 0 }}
            animate={{ x: '40%', opacity: [0, 1, 1, 0] }}
            transition={{ duration: 1.1 * s, delay: 0.25 * s, ease: [0.65, 0, 0.35, 1] }}
          />
          {/* partículas de poeira iluminada */}
          {particles.map((p, i) => (
            <span
              key={i}
              className="absolute rounded-full bg-[color:var(--color-glow)]"
              style={{ left: p.left, top: p.top, width: p.size, height: p.size, opacity: 0, animation: `floaty ${p.dur}s ease-in-out ${p.delay}s infinite`, ['--dx' as string]: p.dx, filter: 'blur(.3px)' }}
            />
          ))}

          <div className="relative flex flex-col items-center px-6 text-center">
            {logoOk && logoUrl && !keyed ? (
              <div className="h-[min(46vh,22rem)]" aria-hidden />
            ) : logoOk && logoUrl && keyed ? (
              <motion.div
                className="relative"
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 1.1 * s, delay: 0.45 * s, ease: [0.22, 1, 0.36, 1] }}
              >
                {/* halo de luz atrás da marca */}
                <motion.div
                  aria-hidden
                  className="pointer-events-none absolute -inset-[20%] rounded-full blur-3xl"
                  style={{ background: 'radial-gradient(closest-side, color-mix(in srgb, var(--color-glow) 30%, transparent), transparent)' }}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: [0, 1, 0.6] }}
                  transition={{ duration: 1.6 * s, delay: 0.8 * s }}
                />
                {/* silhueta → revelação com luz metálica; o brilho acompanha o contorno real da marca */}
                <motion.img
                  src={keyed}
                  alt={name}
                  onError={() => setLogoOk(false)}
                  className="relative h-[min(46vh,22rem)] w-auto max-w-[78vw] object-contain"
                  initial={{ filter: 'brightness(0) drop-shadow(0 0 0px rgba(0,0,0,0))' }}
                  animate={{ filter: ['brightness(0) drop-shadow(0 0 0px rgba(0,0,0,0))', 'brightness(0.4) drop-shadow(0 0 6px rgba(255,42,61,0.2))', 'brightness(1) drop-shadow(0 0 24px rgba(255,42,61,0.35))'] }}
                  transition={{ duration: 1.2 * s, delay: 0.7 * s, times: [0, 0.45, 1] }}
                />
                {/* brilho metálico percorrendo a marca (máscara = alfa da logomarca) */}
                <motion.div
                  aria-hidden
                  className="pointer-events-none absolute inset-0"
                  style={{
                    WebkitMaskImage: `url("${keyed}")`, maskImage: `url("${keyed}")`, WebkitMaskSize: 'contain', maskSize: 'contain',
                    WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat', WebkitMaskPosition: 'center', maskPosition: 'center',
                    background: 'linear-gradient(110deg, transparent 35%, rgba(255,255,255,.85) 50%, transparent 65%)', backgroundSize: '250% 100%',
                  }}
                  initial={{ backgroundPosition: '130% 0' }}
                  animate={{ backgroundPosition: '-130% 0' }}
                  transition={{ duration: 1.1 * s, delay: 1.25 * s, ease: 'easeInOut' }}
                />
              </motion.div>
            ) : (
              <motion.span
                className="font-display text-metal metal-shine text-6xl font-black uppercase sm:text-8xl"
                initial={{ opacity: 0, letterSpacing: '0.4em' }}
                animate={{ opacity: 1, letterSpacing: '0.06em' }}
                transition={{ duration: 1.2 * s, delay: 0.5 * s, ease: [0.22, 1, 0.36, 1] }}
              >
                {name}
              </motion.span>
            )}
            {/* com logomarca, o nome já faz parte da arte; o texto do nome aparece só sem logo */}
            <motion.div className="hairline mt-5 w-48" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.8 * s, delay: 1.5 * s }} />
            {phrase && (
              <motion.p
                className="mt-4 font-serif text-xl italic text-ash sm:text-2xl"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.8 * s, delay: 1.7 * s }}
              >
                {phrase}
              </motion.p>
            )}
          </div>

          <button
            onClick={finish}
            className="absolute bottom-6 right-6 text-[0.68rem] uppercase tracking-[0.3em] text-white/45 transition hover:text-white"
          >
            Pular introdução
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
