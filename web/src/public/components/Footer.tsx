import { Link } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { WEEKDAYS_SHORT, fmtPhone, waLink } from '../../lib/format';
import { Reveal } from '../../lib/motion';
import { useSiteData } from '../../lib/site';
import { Brand } from './Header';
import { InstagramIcon, WhatsAppIcon } from './Icons';
import { Container } from './Section';

export default function Footer() {
  const { content, hours, services } = useSiteData();
  const c = content.contact;
  const l = content.location;
  const open = hours.filter((h) => h.open);
  return (
    <Reveal as="div" kind="fade">
      <footer className="border-t border-white/[0.06] bg-[#070708] pb-8 pt-20">
        <Container>
          <div className="grid gap-12 md:grid-cols-2 lg:grid-cols-4">
            <div>
              <Brand large />
              <p className="mt-5 max-w-xs text-sm leading-relaxed text-ash">{content.footer.text}</p>
              <div className="mt-6 flex gap-3">
                {c.instagramUrl && (
                  <a href={c.instagramUrl} target="_blank" rel="noopener noreferrer" aria-label="Instagram" className="flex size-10 items-center justify-center rounded-full border border-white/10 text-ash transition hover:border-accent hover:text-accent">
                    <InstagramIcon className="size-4" />
                  </a>
                )}
                {c.whatsapp && (
                  <a href={waLink(c.whatsapp, c.whatsappMessage)} target="_blank" rel="noopener noreferrer" aria-label="WhatsApp" className="flex size-10 items-center justify-center rounded-full border border-white/10 text-ash transition hover:border-accent hover:text-accent">
                    <WhatsAppIcon className="size-4" />
                  </a>
                )}
              </div>
            </div>
            <div>
              <h3 className="eyebrow">Endereço</h3>
              <address className="mt-4 text-sm not-italic leading-relaxed text-ash">
                {l.street}<br />{l.neighborhood} — {l.city}/{l.state}<br />CEP {l.zip}
              </address>
              {(c.phone || c.whatsapp) && <p className="mt-3 text-sm text-ash">{fmtPhone(c.phone || c.whatsapp)}</p>}
              {c.email && <p className="text-sm text-ash">{c.email}</p>}
            </div>
            <div>
              <h3 className="eyebrow">Horários</h3>
              <ul className="mt-4 space-y-1 text-sm text-ash">
                {open.length === 0 && <li>Consulte pelo WhatsApp</li>}
                {open.map((h) => (
                  <li key={h.weekday}><span className="inline-block w-10 text-bone/80">{WEEKDAYS_SHORT[h.weekday]}</span> {h.ranges.map(([a, b]) => `${a}–${b}`).join(' · ')}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="eyebrow">Navegação</h3>
              <ul className="mt-4 space-y-2 text-sm">
                <li><Link to="/agendar" className="text-ash hover:text-accent">Agendamento online</Link></li>
                {services.slice(0, 3).map((s) => (
                  <li key={s.id}><Link to={`/agendar?servico=${s.id}`} className="text-ash hover:text-accent">{s.name}</Link></li>
                ))}
                <li><Link to="/barber-shop" className="text-ash hover:text-accent">Barber Shop</Link></li>
                <li><Link to="/shop" className="text-ash hover:text-accent">Shop</Link></li>
                <li><Link to="/privacidade" className="text-ash hover:text-accent">Política de privacidade</Link></li>
              </ul>
            </div>
          </div>
          <div className="mt-16 flex flex-col items-center justify-between gap-4 border-t border-white/[0.06] pt-6 text-xs text-smoke sm:flex-row">
            <p>© {new Date().getFullYear()} {content.brand.name}. {content.footer.copyright}</p>
            {/* acesso administrativo discreto — a proteção real é a autenticação no servidor */}
            <Link to="/admin/login" aria-label="Área restrita" title="Área restrita" className="p-1 text-white/15 transition-colors hover:text-white/40">
              <Lock className="size-3" />
            </Link>
          </div>
        </Container>
      </footer>
    </Reveal>
  );
}
