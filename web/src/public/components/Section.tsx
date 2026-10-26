import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Reveal } from '../../lib/motion';
import { RazorLine } from './Icons';

export function SectionHeading({ eyebrow, title, subtitle, align = 'left' }: { eyebrow?: string; title: string; subtitle?: string; align?: 'left' | 'center' }) {
  return (
    <div className={`mb-12 max-w-3xl sm:mb-16 ${align === 'center' ? 'mx-auto text-center' : ''}`}>
      {eyebrow && (
        <Reveal kind="fade">
          <p className={`eyebrow flex items-center gap-3 ${align === 'center' ? 'justify-center' : ''}`}>
            <RazorLine className="h-3 w-14 text-accent" />
            {eyebrow}
          </p>
        </Reveal>
      )}
      <Reveal kind="mask" delay={0.05}>
        <h2 className="font-display mt-4 text-5xl font-black uppercase leading-[0.92] text-bone sm:text-6xl lg:text-7xl">{title}</h2>
      </Reveal>
      {subtitle && (
        <Reveal kind="up" delay={0.15}>
          <p className="mt-5 text-base leading-relaxed text-ash sm:text-lg">{subtitle}</p>
        </Reveal>
      )}
    </div>
  );
}

/** Link interno (SPA) ou externo conforme o destino configurado no painel. */
export function SmartLink({ href, className, children, ...rest }: { href: string; className?: string; children: ReactNode; 'aria-label'?: string }) {
  if (href.startsWith('/')) return <Link to={href} className={className} {...rest}>{children}</Link>;
  if (href.startsWith('#')) return <Link to={'/' + href} className={className} {...rest}>{children}</Link>;
  return <a href={href} className={className} target="_blank" rel="noopener noreferrer" {...rest}>{children}</a>;
}

export const Container = ({ children, className = '' }: { children: ReactNode; className?: string }) => (
  <div className={`mx-auto w-full max-w-7xl px-4 sm:px-6 ${className}`}>{children}</div>
);
