import { Suspense, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { PageFallback } from '../App';
import { CartProvider } from '../lib/cart';
import { keyedLogo } from '../lib/logo';
import { FxProvider } from '../lib/motion';
import { SiteProvider, useSite } from '../lib/site';
import Footer from './components/Footer';
import Header from './components/Header';
import Intro, { shouldShowIntro } from './components/Intro';
import { NavSweep, PageTransition } from './components/NavTransition';

function Shell() {
  const { data, error, reload } = useSite();
  const { pathname } = useLocation();
  const [introDecided] = useState(() => ({ pathname }));
  const [introOpen, setIntroOpen] = useState<boolean | null>(null);
  const decided = useRef<boolean | null>(null);

  if (error && !data) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="font-display text-4xl font-black uppercase">Não foi possível carregar</p>
        <p className="text-ash">{error}</p>
        <button className="btn-razor" onClick={() => reload()}>Tentar novamente</button>
      </div>
    );
  }
  if (!data) return <div className="min-h-screen bg-ink" aria-busy="true" />;

  const a = data.content.animations;
  // prepara cedo a versão transparente da logomarca (abertura e cabeçalho)
  if (a.introLogoUrl) void keyedLogo(a.introLogoUrl);
  if (data.content.brand.logoUrl) void keyedLogo(data.content.brand.logoUrl);
  // Decide uma única vez (na primeira carga) se a abertura será exibida
  if (decided.current === null) decided.current = shouldShowIntro(a, introDecided.pathname);
  const showIntro = introOpen ?? decided.current;

  return (
    <FxProvider settings={a}>
      {data.preview && (
        <div className="fixed inset-x-0 top-0 z-[95] bg-accent py-1 text-center text-xs font-bold uppercase tracking-widest text-white">
          Pré-visualização do rascunho — ainda não publicado
        </div>
      )}
      {showIntro && (
        <Intro
          name={data.content.brand.name}
          logoUrl={a.introLogoUrl || data.content.brand.logoUrl}
          phrase={a.introPhrase}
          durationMs={a.introDurationMs}
          onDone={() => setIntroOpen(false)}
        />
      )}
      <Header ready={!showIntro} />
      <NavSweep />
      <main id="conteudo">
        <Suspense fallback={<PageFallback />}>
          <PageTransition>
            <Outlet context={{ introDone: !showIntro }} />
          </PageTransition>
        </Suspense>
      </main>
      <Footer />
    </FxProvider>
  );
}

export default function PublicLayout() {
  return (
    <SiteProvider>
      <CartProvider>
        <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:bg-accent focus:px-4 focus:py-2 focus:text-white">
          Pular para o conteúdo
        </a>
        <Shell />
      </CartProvider>
    </SiteProvider>
  );
}
