import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { motion } from 'motion/react';
import { useFx } from '../../lib/motion';

/**
 * Ao trocar de aba no menu (ou em qualquer navegação), um feixe de laser diagonal atravessa a tela.
 * É só decoração: fica acima do conteúdo, sem capturar cliques, e some sozinho em ~0,7 s.
 */
export function NavSweep() {
  const fx = useFx();
  const { key } = useLocation();
  const first = useRef(true);
  const [run, setRun] = useState(0);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!fx.reduced) setRun((r) => r + 1);
  }, [key, fx.reduced]);
  useEffect(() => {
    if (!run) return;
    const t = setTimeout(() => setRun(0), 800);
    return () => clearTimeout(t);
  }, [run]);
  if (!run) return null;
  return (
    <div key={run} className="nav-sweep" aria-hidden>
      <div className="nav-sweep__veil" />
      <div className="nav-sweep__beam" />
    </div>
  );
}

/** Conteúdo de cada página entra suavemente ao mudar de rota (somente entrada: nunca atrasa a exibição). */
export function PageTransition({ children }: { children: ReactNode }) {
  const fx = useFx();
  const { pathname } = useLocation();
  if (fx.reduced) return <>{children}</>;
  return (
    // apenas opacidade/deslocamento: um filter persistente quebraria elementos fixos (ex.: galeria ampliada)
    <motion.div key={pathname} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}>
      {children}
    </motion.div>
  );
}
