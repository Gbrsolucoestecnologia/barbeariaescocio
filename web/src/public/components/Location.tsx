import { MapPin, Navigation, Phone, Mail, Clock } from 'lucide-react';
import { motion } from 'motion/react';
import { WEEKDAYS, fmtPhone, waLink } from '../../lib/format';
import { Reveal } from '../../lib/motion';
import { useSiteData } from '../../lib/site';
import { InstagramIcon, WhatsAppIcon } from './Icons';
import { Container, SectionHeading } from './Section';

export function addressLine(l: ReturnType<typeof useSiteData>['content']['location']) {
  return `${l.street} — ${l.neighborhood}, ${l.city}/${l.state} — CEP ${l.zip}`;
}

export function mapsRouteUrl(l: ReturnType<typeof useSiteData>['content']['location']) {
  return l.mapsLink || `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${l.street}, ${l.neighborhood}, ${l.city} - ${l.state}, ${l.zip}`)}`;
}

export function Location() {
  const { content, hours } = useSiteData();
  const l = content.location;
  const route = mapsRouteUrl(l);
  const search = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${content.brand.name}, ${l.street}, ${l.city}`)}`;
  return (
    <section id="localizacao" className="relative border-t border-white/[0.05] py-24 sm:py-36">
      <Container>
        <SectionHeading eyebrow={content.sections.locationEyebrow} title={content.sections.locationTitle} />
        <div className="grid gap-10 lg:grid-cols-5">
          <Reveal kind="left" className="space-y-8 lg:col-span-2">
            <div className="flex gap-4">
              <MapPin className="mt-1 size-5 shrink-0 text-accent" />
              <div>
                <p className="text-lg text-bone">{l.street}</p>
                <p className="text-ash">{l.neighborhood} — {l.city}/{l.state}</p>
                <p className="text-ash">CEP {l.zip}</p>
                {l.reference && <p className="mt-2 text-sm text-smoke">Referência: {l.reference}</p>}
              </div>
            </div>
            <div className="flex gap-4">
              <Clock className="mt-1 size-5 shrink-0 text-accent" />
              <ul className="w-full space-y-1 text-sm">
                {[1, 2, 3, 4, 5, 6, 0].map((wd) => {
                  const d = hours.find((h) => h.weekday === wd);
                  return (
                    <li key={wd} className="flex justify-between gap-4 border-b border-white/5 py-1.5">
                      <span className="text-ash">{WEEKDAYS[wd]}</span>
                      <span className={d?.open ? 'text-bone' : 'text-smoke'}>{d?.open ? d.ranges.map(([a, b]) => `${a}–${b}`).join(' · ') : 'Fechado'}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <motion.a whileTap={{ scale: 0.97 }} href={route} target="_blank" rel="noopener noreferrer" className="btn-razor">
                <Navigation className="size-4" /> Como chegar
              </motion.a>
              <motion.a whileTap={{ scale: 0.97 }} href={search} target="_blank" rel="noopener noreferrer" className="btn-ghost">
                Abrir no Google Maps
              </motion.a>
            </div>
          </Reveal>
          <Reveal kind="right" delay={0.1} className="lg:col-span-3">
            <div className="relative aspect-[4/3] overflow-hidden border border-white/10 bg-coal lg:aspect-auto lg:h-full lg:min-h-[420px]">
              {l.mapsEmbedUrl ? (
                <iframe
                  title={`Mapa — ${content.brand.name}`}
                  src={l.mapsEmbedUrl}
                  className="absolute inset-0 h-full w-full grayscale-[0.6] invert-[0.9] hue-rotate-180"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  allowFullScreen
                />
              ) : (
                <a href={route} target="_blank" rel="noopener noreferrer" className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center text-ash hover:text-bone">
                  <MapPin className="size-10 text-accent" />
                  <span>Ver localização no Google Maps</span>
                </a>
              )}
            </div>
          </Reveal>
        </div>
      </Container>
    </section>
  );
}

export function Contact() {
  const { content } = useSiteData();
  const c = content.contact;
  const items = [
    c.whatsapp && { icon: WhatsAppIcon, label: 'WhatsApp', value: fmtPhone(c.whatsapp), href: waLink(c.whatsapp, c.whatsappMessage), cta: 'Iniciar conversa' },
    c.instagramUrl && { icon: InstagramIcon, label: 'Instagram', value: c.instagramUser || 'Perfil', href: c.instagramUrl, cta: 'Abrir perfil' },
    c.phone && { icon: Phone, label: 'Telefone', value: fmtPhone(c.phone), href: `tel:+${c.phone.replace(/\D/g, '').replace(/^(?!55)/, '55')}`, cta: 'Ligar' },
    c.email && { icon: Mail, label: 'E-mail', value: c.email, href: `mailto:${c.email}`, cta: 'Enviar e-mail' },
  ].filter(Boolean) as { icon: any; label: string; value: string; href: string; cta: string }[];

  return (
    <section id="contato" className="relative overflow-hidden bg-[#0c0c0d] py-24 sm:py-36">
      <div aria-hidden className="absolute -left-40 top-0 size-[520px] rounded-full blur-3xl" style={{ background: 'color-mix(in srgb, var(--color-glow) 10%, transparent)' }} />
      <Container className="relative">
        <SectionHeading eyebrow={content.sections.contactEyebrow} title={content.sections.contactTitle} />
        {items.length === 0 ? (
          <p className="text-ash">Canais de contato em breve.</p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {items.map((it, i) => (
              <Reveal as="li" key={it.label} kind="up" delay={i * 0.08}>
                <a href={it.href} target={it.href.startsWith('http') ? '_blank' : undefined} rel="noopener noreferrer" className="group flex h-full flex-col border border-white/[0.08] bg-ink p-6 transition duration-300 hover:-translate-y-1 hover:border-accent/50">
                  <span className="flex size-12 items-center justify-center rounded-full border border-white/10 transition duration-300 group-hover:rotate-[-8deg] group-hover:scale-110 group-hover:border-accent group-hover:text-accent">
                    <it.icon className="size-5" />
                  </span>
                  <span className="eyebrow mt-6 text-[0.62rem]">{it.label}</span>
                  <span className="mt-1 break-all text-lg text-bone">{it.value}</span>
                  <span className="mt-auto pt-5 text-xs uppercase tracking-[0.2em] text-ash transition group-hover:text-accent">{it.cta} →</span>
                </a>
              </Reveal>
            ))}
          </ul>
        )}
      </Container>
    </section>
  );
}
