import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Menu, ShoppingBag, X } from 'lucide-react';
import { useCart } from '../../lib/cart';
import { useKeyedLogo } from '../../lib/logo';
import { useFx } from '../../lib/motion';
import { useSiteData } from '../../lib/site';

export const NAV = [
  { label: 'Início', to: '/#inicio' },
  { label: 'Serviços e planos', to: '/#servicos' },
  { label: 'Agendamento', to: '/#agendamento' },
  { label: 'Galeria', to: '/#galeria' },
  { label: 'Barber Shop', to: '/barber-shop' },
  { label: 'Shop', to: '/shop' },
  { label: 'Localização', to: '/#localizacao' },
  { label: 'Contato', to: '/#contato' },
];

/** Seções da página inicial → item do menu que fica ativo enquanto a seção está na tela. */
const SPY: [string, string][] = [
  ['inicio', '/#inicio'], ['sobre', '/#inicio'], ['servicos', '/#servicos'], ['agendamento', '/#agendamento'], ['galeria', '/#galeria'],
  ['barber-shop', '/barber-shop'], ['shop', '/shop'], ['localizacao', '/#localizacao'], ['contato', '/#contato'],
];

export function Brand({ compact = false, large = false, shine = false }: { compact?: boolean; large?: boolean; shine?: boolean }) {
  const { content } = useSiteData();
  const [ok, setOk] = useState(true);
  const src = useKeyedLogo(content.brand.logoUrl || undefined);
  const size = large ? 'h-28' : compact ? 'h-12' : 'h-16 lg:h-[4.5rem]';
  if (content.brand.logoUrl && ok && !src) return <span className={`inline-block aspect-square ${size}`} aria-label={content.brand.name} />;
  return content.brand.logoUrl && ok && src ? (
    <span className="relative inline-flex">
      <img src={src} alt={content.brand.name} onError={() => setOk(false)} className={`w-auto object-contain transition-all duration-300 ${size}`} />
      {/* reflexo metálico periódico, recortado no formato da logomarca */}
      {shine && (
        <span
          aria-hidden
          className="logo-shine pointer-events-none absolute inset-0"
          style={{ WebkitMaskImage: `url("${src}")`, maskImage: `url("${src}")`, WebkitMaskSize: 'contain', maskSize: 'contain', WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat', WebkitMaskPosition: 'center', maskPosition: 'center' }}
        />
      )}
    </span>
  ) : (
    <span className={`font-display font-black uppercase tracking-[0.08em] text-bone transition-all duration-300 ${shine ? 'text-metal metal-shine' : ''} ${compact ? 'text-2xl' : 'text-3xl'}`}>{content.brand.name}</span>
  );
}

/** Item ativo: na página inicial segue a seção visível (scroll-spy); nas demais, a rota. */
function useActiveNav(pathname: string) {
  const [spy, setSpy] = useState('/#inicio');
  const lockUntil = useRef(0);
  useEffect(() => {
    if (pathname !== '/') return;
    let frame = 0;
    const update = () => {
      frame = 0;
      if (Date.now() < lockUntil.current) return; // durante a rolagem disparada por um clique, mantém o destino
      const line = window.innerHeight * 0.35;
      let current = '/#inicio';
      for (const [id, to] of SPY) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= line) current = to;
      }
      setSpy(current);
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    };
  }, [pathname]);
  const select = (to: string) => {
    if (to.startsWith('/#')) {
      setSpy(to);
      lockUntil.current = Date.now() + 1100;
    }
  };
  const active = pathname === '/' ? spy : NAV.find((n) => !n.to.startsWith('/#') && pathname.startsWith(n.to))?.to ?? null;
  return { active, select };
}

export default function Header({ ready }: { ready: boolean }) {
  const fx = useFx();
  const { pathname, hash } = useLocation();
  const { cart, bump } = useCart();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const { active, select } = useActiveNav(pathname);
  const overHero = pathname === '/';

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => setOpen(false), [pathname, hash]);
  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
  }, [open]);

  const solid = scrolled || !overHero || open;
  const anim = ready && !fx.reduced;
  const slide = { type: 'spring' as const, stiffness: 420, damping: 34, mass: 0.7 };

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 transition-[background,box-shadow,backdrop-filter,height] duration-500 ${
        solid ? 'bg-[#0b0b0c]/80 shadow-[0_10px_40px_-20px_rgba(0,0,0,.9)] backdrop-blur-md' : 'bg-transparent'
      }`}
    >
      <div className={`mx-auto flex max-w-7xl items-center justify-between gap-6 px-4 transition-[height] duration-500 sm:px-6 ${scrolled ? 'h-16' : 'h-20 lg:h-24'}`}>
        <motion.div
          initial={anim ? { opacity: 0, scale: 0.85, filter: 'brightness(0)' } : false}
          animate={{ opacity: 1, scale: 1, filter: 'brightness(1)' }}
          transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
          whileHover={fx.reduced ? undefined : { scale: 1.04 }}
        >
          <Link to="/#inicio" aria-label="Página inicial" className="flex items-center" onClick={() => select('/#inicio')}>
            <Brand compact={scrolled} shine={!fx.reduced} />
          </Link>
        </motion.div>

        <nav className="hidden items-center gap-1 xl:flex 2xl:gap-3" aria-label="Principal">
          {NAV.map((n, i) => {
            const isActive = active === n.to;
            return (
              <motion.div key={n.to} className="relative" initial={anim ? { opacity: 0, x: 14 } : false} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.5, delay: 0.15 + i * 0.06, ease: [0.22, 1, 0.36, 1] }}>
                {/* indicador que desliza entre os itens ao trocar de aba ou ao rolar a página */}
                {isActive && (
                  <motion.span layoutId="nav-active" transition={fx.reduced ? { duration: 0 } : slide} className="pointer-events-none absolute inset-x-0 -bottom-1 top-0 rounded-sm" aria-hidden>
                    <span className="absolute inset-0 rounded-sm bg-white/[0.06]" />
                    <span className="absolute inset-x-2 -bottom-px h-[2px] rounded-full bg-accent shadow-[0_0_12px_2px_var(--color-glow)]" />
                  </motion.span>
                )}
                <Link to={n.to} onClick={() => select(n.to)} className={`nav-link block ${isActive ? '!text-bone' : ''}`} aria-current={isActive ? 'page' : undefined}>
                  {n.label}
                </Link>
              </motion.div>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-3">
          <Link to="/carrinho" aria-label={`Carrinho (${cart?.totals.count ?? 0} itens)`} className="relative p-2 text-bone/85 transition hover:text-accent">
            <motion.span key={bump} className="block" animate={bump ? { scale: [1, 1.25, 1], rotate: [0, -8, 0] } : undefined} transition={{ duration: 0.45 }}>
              <ShoppingBag className="size-5" />
            </motion.span>
            {!!cart?.totals.count && (
              <span className="absolute -right-0.5 -top-0.5 flex size-4.5 items-center justify-center rounded-full bg-accent text-[0.62rem] font-bold text-white">
                {cart.totals.count}
              </span>
            )}
          </Link>
          <motion.div initial={anim ? { opacity: 0, y: -6 } : false} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.75 }} className="hidden sm:block">
            <span className="cta-pulse relative inline-flex rounded-[2px]">
              <Link to="/agendar" className="btn-razor !px-5 !py-3">Agendar meu corte</Link>
            </span>
          </motion.div>
          <button className="p-2 text-bone xl:hidden" aria-label={open ? 'Fechar menu' : 'Abrir menu'} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            {open ? <X className="size-6" /> : <Menu className="size-6" />}
          </button>
        </div>
      </div>

      {/* linha de laser na base do cabeçalho: desenha ao carregar e recebe um brilho que percorre a borda */}
      <motion.div
        aria-hidden
        className={`header-laser pointer-events-none absolute inset-x-0 bottom-0 h-px origin-left transition-opacity duration-500 ${solid ? 'opacity-100' : 'opacity-60'}`}
        initial={anim ? { scaleX: 0 } : false}
        animate={{ scaleX: 1 }}
        transition={{ duration: 1.2, delay: 0.3, ease: [0.65, 0, 0.35, 1] }}
      >
        {!fx.reduced && <span className="header-laser-glint" />}
      </motion.div>

      <AnimatePresence>
        {open && (
          <motion.nav
            aria-label="Menu móvel"
            className="fixed inset-x-0 bottom-0 top-16 z-40 overflow-y-auto bg-[#09090a]/97 backdrop-blur-xl xl:hidden"
            initial={{ opacity: 0, clipPath: 'inset(0 0 100% 0)' }}
            animate={{ opacity: 1, clipPath: 'inset(0 0 0% 0)' }}
            exit={{ opacity: 0, clipPath: 'inset(0 0 100% 0)' }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          >
            <ul className="flex flex-col px-6 py-8">
              {NAV.map((n, i) => {
                const isActive = active === n.to;
                return (
                  <motion.li key={n.to} className="relative" initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.08 + i * 0.04 }}>
                    {isActive && <motion.span layoutId="nav-active-mobile" transition={slide} aria-hidden className="absolute -left-6 bottom-3 top-3 w-1 rounded-r bg-accent shadow-[0_0_14px_2px_var(--color-glow)]" />}
                    <Link to={n.to} onClick={() => select(n.to)} aria-current={isActive ? 'page' : undefined}
                      className={`font-display flex items-center justify-between border-b border-white/5 py-4 text-3xl font-extrabold uppercase tracking-wide transition-colors active:text-accent ${isActive ? 'text-accent' : 'text-bone'}`}>
                      {n.label}
                      <span className={`h-px bg-accent/60 transition-all duration-300 ${isActive ? 'w-14 bg-accent' : 'w-8'}`} />
                    </Link>
                  </motion.li>
                );
              })}
            </ul>
            <div className="px-6 pb-10">
              <Link to="/agendar" className="btn-razor w-full">Agendar meu corte</Link>
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
