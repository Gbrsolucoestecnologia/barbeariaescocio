import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from './api';

export interface Service {
  id: number; name: string; slug: string; kind: 'servico' | 'plano'; description: string; includes: string[];
  price_cents: number; promo_price_cents: number | null; duration_min: number; cover_url: string | null;
  availability_note: string; featured: number; images: string[]; professionals: { id: number; name: string }[];
}
export interface ProductCard {
  id: number; store: 'barber' | 'shop'; name: string; slug: string; category_name: string | null; brand: string;
  price_cents: number; final_price_cents: number; on_sale: boolean; in_stock: boolean; images: string[];
}
export interface Animations {
  introEnabled: boolean; introLogoUrl: string; introPhrase: string; introDurationMs: number; introFrequency: 'session' | 'always';
  sectionAnimations: boolean; parallax: boolean; intensity: 'suave' | 'moderada' | 'cinematografica'; hoverEffects: boolean; glowColor: string;
}
export interface SiteData {
  preview: boolean;
  content: {
    brand: { name: string; tagline: string; logoUrl: string; accent: string; accentSoft: string };
    seo: { title: string; description: string; keywords: string; ogImage: string };
    hero: { eyebrow: string; title: string; description: string; bgImage: string; bgVideo: string; primaryLabel: string; primaryHref: string; secondaryLabel: string; secondaryHref: string };
    about: { eyebrow: string; title: string; history: string; experience: string; differentials: { title: string; text: string }[]; photos: string[] };
    sections: Record<string, string>;
    location: { street: string; neighborhood: string; city: string; state: string; zip: string; reference: string; mapsEmbedUrl: string; mapsLink: string };
    contact: { phone: string; whatsapp: string; whatsappMessage: string; instagramUser: string; instagramUrl: string; email: string };
    footer: { text: string; copyright: string };
    animations: Animations;
  };
  services: Service[];
  professionals: { id: number; name: string; title: string; bio: string; photo_url: string | null; instagram: string | null }[];
  hours: { weekday: number; open: boolean; ranges: [string, string][] }[];
  gallery: { id: number; type: 'image' | 'video' | 'embed'; url: string; thumb_url: string | null; caption: string; category: string }[];
  products: { barber: ProductCard[]; shop: ProductCard[] };
  booking: { windowDays: number; suspended: boolean; suspendedMessage: string };
  store: {
    pickupEnabled: boolean; deliveryEnabled: boolean; deliveryFeeCents: number; freeShippingAboveCents: number; deliveryNote: string;
    whatsappSalesEnabled: boolean; payInStoreEnabled: boolean; onlinePaymentAvailable: boolean;
  };
  policies: { cancellation: string; service: string };
}

interface SiteCtx { data: SiteData | null; error: string | null; reload: () => Promise<void> }
const Ctx = createContext<SiteCtx>({ data: null, error: null, reload: async () => {} });

export function SiteProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<SiteData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const preview = new URLSearchParams(window.location.search).get('preview') === '1';

  const reload = useCallback(async () => {
    try {
      setData(await api.get<SiteData>(`/api/public/site${preview ? '?preview=1' : ''}`));
      setError(null);
    } catch (e: any) {
      setError(e.message);
    }
  }, [preview]);

  useEffect(() => {
    void reload();
  }, [reload]);

  // Aplica cores da identidade visual e o título da página a partir do banco
  useEffect(() => {
    if (!data) return;
    const root = document.documentElement;
    root.style.setProperty('--accent', data.content.brand.accent);
    root.style.setProperty('--accent-soft', data.content.brand.accentSoft);
    root.style.setProperty('--glow', data.content.animations.glowColor || data.content.brand.accent);
    if (!window.location.pathname.startsWith('/admin')) document.title = data.content.seo.title;
  }, [data]);

  return <Ctx.Provider value={useMemo(() => ({ data, error, reload }), [data, error, reload])}>{children}</Ctx.Provider>;
}

export const useSite = () => useContext(Ctx);

/** Retorna o conteúdo já carregado (componentes públicos só renderizam depois do carregamento). */
export function useSiteData(): SiteData {
  const { data } = useContext(Ctx);
  if (!data) throw new Error('SiteData não carregado');
  return data;
}
