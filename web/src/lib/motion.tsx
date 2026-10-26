import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { motion, useReducedMotion, type HTMLMotionProps } from 'motion/react';
import type { Animations } from './site';

interface FxSettings {
  reduced: boolean;      // preferência do sistema ou animações de seção desativadas
  parallax: boolean;
  hover: boolean;
  k: number;             // multiplicador de intensidade
}

const Ctx = createContext<FxSettings>({ reduced: false, parallax: false, hover: true, k: 1 });

/** Dispositivos com pouca capacidade recebem parallax desligado para manter a rolagem fluida. */
function lowPower() {
  const nav = navigator as any;
  return (nav.hardwareConcurrency && nav.hardwareConcurrency <= 4) || nav.connection?.saveData === true || window.matchMedia('(pointer: coarse)').matches;
}

export function FxProvider({ settings, children }: { settings: Animations; children: ReactNode }) {
  const prefersReduced = useReducedMotion() ?? false;
  const [weak] = useState(lowPower);
  const value = useMemo<FxSettings>(() => {
    const k = settings.intensity === 'suave' ? 0.55 : settings.intensity === 'cinematografica' ? 1.6 : 1;
    const reduced = prefersReduced || !settings.sectionAnimations;
    return { reduced, parallax: settings.parallax && !prefersReduced && !weak, hover: settings.hoverEffects, k };
  }, [settings, prefersReduced, weak]);

  useEffect(() => {
    document.documentElement.classList.toggle('fx-hover', value.hover && !prefersReduced);
  }, [value.hover, prefersReduced]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useFx = () => useContext(Ctx);

type RevealKind = 'up' | 'left' | 'right' | 'fade' | 'zoom' | 'mask';

/** Revela o conteúdo quando entra na tela. Sem animação: renderiza estático (conteúdo sempre acessível). */
export function Reveal({ kind = 'up', delay = 0, children, className, as = 'div', ...rest }:
  { kind?: RevealKind; delay?: number; children: ReactNode; className?: string; as?: 'div' | 'li' | 'section' | 'article' } & Omit<HTMLMotionProps<'div'>, 'children'>) {
  const fx = useFx();
  const Comp = motion[as] as typeof motion.div;
  if (fx.reduced) return <Comp className={className} {...rest}>{children}</Comp>;
  const d = 28 * fx.k;
  const initial =
    kind === 'up' ? { opacity: 0, y: d } :
    kind === 'left' ? { opacity: 0, x: -d * 1.6 } :
    kind === 'right' ? { opacity: 0, x: d * 1.6 } :
    kind === 'zoom' ? { opacity: 0, scale: 1 - 0.06 * fx.k } :
    kind === 'mask' ? { opacity: 0, clipPath: 'inset(0 0 100% 0)' } :
    { opacity: 0 };
  const animate = kind === 'mask' ? { opacity: 1, clipPath: 'inset(0 0 0% 0)' } : { opacity: 1, x: 0, y: 0, scale: 1 };
  return (
    <Comp
      className={className}
      initial={initial}
      whileInView={animate}
      viewport={{ once: true, margin: '0px 0px -12% 0px' }}
      transition={{ duration: kind === 'mask' ? 1.1 : 0.8, delay, ease: [0.22, 1, 0.36, 1] }}
      {...rest}
    >
      {children}
    </Comp>
  );
}
