import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronLeft, ChevronRight, Play, X } from 'lucide-react';
import { useFx } from '../../lib/motion';
import { useSiteData } from '../../lib/site';
import { Container, SectionHeading } from './Section';

export const GALLERY_CATEGORIES: Record<string, string> = {
  ambiente: 'Ambiente', estacoes: 'Cadeiras e estações', trabalhos: 'Trabalhos', cortes: 'Cortes', barbas: 'Barbas',
  equipe: 'Equipe', bastidores: 'Bastidores', videos: 'Vídeos',
};

type Item = ReturnType<typeof useSiteData>['gallery'][number];

function Lightbox({ items, index, onClose, onNav }: { items: Item[]; index: number; onClose: () => void; onNav: (d: number) => void }) {
  const it = items[index];
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') onNav(1);
      if (e.key === 'ArrowLeft') onNav(-1);
    };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [onClose, onNav]);
  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={it.caption || 'Mídia ampliada'}
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/92 p-4 backdrop-blur-sm"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.figure
        key={it.id}
        initial={{ opacity: 0, scale: 0.94 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="relative flex max-h-full w-full max-w-5xl flex-col items-center"
        onClick={(e) => e.stopPropagation()}
      >
        {it.type === 'image' && <img src={it.url} alt={it.caption} className="max-h-[80vh] w-auto object-contain" />}
        {it.type === 'video' && <video src={it.url} poster={it.thumb_url || undefined} controls playsInline className="max-h-[80vh] w-full" />}
        {it.type === 'embed' && (
          <div className="aspect-video w-full">
            <iframe src={it.url} title={it.caption || 'Vídeo'} className="h-full w-full" allow="encrypted-media; picture-in-picture; fullscreen" loading="lazy" />
          </div>
        )}
        {(it.caption || it.category) && (
          <figcaption className="mt-4 text-center text-sm text-ash">
            <span className="eyebrow mr-3">{GALLERY_CATEGORIES[it.category]}</span>
            {it.caption}
          </figcaption>
        )}
      </motion.figure>
      <button aria-label="Fechar" onClick={onClose} className="absolute right-4 top-4 p-2 text-bone hover:text-accent"><X className="size-7" /></button>
      {items.length > 1 && (
        <>
          <button aria-label="Anterior" onClick={(e) => { e.stopPropagation(); onNav(-1); }} className="absolute left-2 top-1/2 -translate-y-1/2 p-3 text-bone hover:text-accent"><ChevronLeft className="size-8" /></button>
          <button aria-label="Próxima" onClick={(e) => { e.stopPropagation(); onNav(1); }} className="absolute right-2 top-1/2 -translate-y-1/2 p-3 text-bone hover:text-accent"><ChevronRight className="size-8" /></button>
        </>
      )}
    </motion.div>
  );
}

export default function Gallery() {
  const { gallery, content } = useSiteData();
  const fx = useFx();
  const [cat, setCat] = useState('todas');
  const [open, setOpen] = useState<number | null>(null);
  const cats = useMemo(() => ['todas', ...Object.keys(GALLERY_CATEGORIES).filter((c) => gallery.some((g) => g.category === c))], [gallery]);
  const items = cat === 'todas' ? gallery : gallery.filter((g) => g.category === cat);

  return (
    <section id="galeria" className="relative py-24 sm:py-36">
      <Container>
        <SectionHeading eyebrow={content.sections.galleryEyebrow} title={content.sections.galleryTitle} />
        {gallery.length === 0 ? (
          <p className="text-ash">Em breve, fotos do nosso ambiente e dos trabalhos realizados.</p>
        ) : (
          <>
            {cats.length > 2 && (
              <div className="no-scrollbar -mx-4 mb-10 flex gap-2 overflow-x-auto px-4" role="tablist" aria-label="Categorias da galeria">
                {cats.map((c) => (
                  <button
                    key={c}
                    role="tab"
                    aria-selected={cat === c}
                    onClick={() => setCat(c)}
                    className={`shrink-0 border px-4 py-2 text-[0.68rem] font-semibold uppercase tracking-[0.2em] transition ${cat === c ? 'border-accent bg-accent text-white' : 'border-white/15 text-ash hover:border-white/40 hover:text-bone'}`}
                  >
                    {c === 'todas' ? 'Todas' : GALLERY_CATEGORIES[c]}
                  </button>
                ))}
              </div>
            )}
            <motion.ul layout={!fx.reduced} className="columns-2 gap-3 sm:gap-4 lg:columns-3">
              <AnimatePresence mode="popLayout">
                {items.map((g, i) => (
                  <motion.li
                    layout={!fx.reduced}
                    key={g.id}
                    initial={fx.reduced ? false : { opacity: 0, y: 20 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    viewport={{ once: true, margin: '0px 0px -8% 0px' }}
                    transition={{ duration: 0.6, delay: (i % 6) * 0.06 }}
                    className="mb-3 break-inside-avoid sm:mb-4"
                  >
                    <button onClick={() => setOpen(gallery.indexOf(g))} className="group relative block w-full overflow-hidden bg-coal text-left" aria-label={`Ampliar: ${g.caption || GALLERY_CATEGORIES[g.category]}`}>
                      {g.type === 'image' ? (
                        <img src={g.url} alt={g.caption} loading="lazy" className={`w-full ${fx.hover ? 'transition duration-700 group-hover:scale-105' : ''}`} />
                      ) : g.thumb_url ? (
                        <img src={g.thumb_url} alt={g.caption} loading="lazy" className="w-full" />
                      ) : g.type === 'video' ? (
                        <video src={g.url + '#t=0.5'} muted playsInline preload="metadata" className="w-full" />
                      ) : (
                        <div className="flex aspect-video items-center justify-center bg-graphite" />
                      )}
                      {g.type !== 'image' && (
                        <span className="absolute left-1/2 top-1/2 flex size-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/40 bg-black/50 backdrop-blur">
                          <Play className="ml-0.5 size-5 fill-bone text-bone" />
                        </span>
                      )}
                      <span className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/80 via-black/10 to-transparent p-4 opacity-0 transition duration-500 group-hover:opacity-100 group-focus-visible:opacity-100">
                        <span className="eyebrow text-[0.6rem]">{GALLERY_CATEGORIES[g.category]}</span>
                        {g.caption && <span className="mt-1 text-sm text-bone">{g.caption}</span>}
                      </span>
                    </button>
                  </motion.li>
                ))}
              </AnimatePresence>
            </motion.ul>
          </>
        )}
      </Container>
      <AnimatePresence>
        {open != null && (
          <Lightbox items={gallery} index={open} onClose={() => setOpen(null)} onNav={(d) => setOpen((o) => (o == null ? o : (o + d + gallery.length) % gallery.length))} />
        )}
      </AnimatePresence>
    </section>
  );
}

