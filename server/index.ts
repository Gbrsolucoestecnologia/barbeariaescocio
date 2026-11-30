import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { config } from './config.ts';
import { all, closeDb, openDb } from './db/index.ts';
import { loadUser, sameOrigin } from './lib/auth.ts';
import { errorHandler } from './lib/http.ts';
import { publicUrl, remoteStorage } from './lib/storage.ts';
import { adminRouter } from './routes/admin/index.ts';
import { authRouter } from './routes/auth.ts';
import { loadContent, openingHours, publicRouter } from './routes/public.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(root, 'dist');

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  'frame-src https://www.google.com https://maps.google.com https://www.youtube-nocookie.com https://player.vimeo.com https://www.instagram.com',
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ');

const escHtml = (s: string) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Metadados de SEO, Open Graph e dados estruturados (LocalBusiness) gerados a partir do banco. */
function seoHead(urlPath: string) {
  const c = loadContent();
  const abs = (u: string) => (u ? (u.startsWith('http') ? u : config.appUrl + u) : '');
  const og = abs(c.seo.ogImage || c.hero.bgImage || c.brand.logoUrl);
  const loc = c.location;
  const days = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BarberShop',
    name: c.brand.name,
    description: c.seo.description,
    url: config.appUrl,
    image: og || undefined,
    logo: abs(c.brand.logoUrl) || undefined,
    telephone: c.contact.phone || undefined,
    address: { '@type': 'PostalAddress', streetAddress: loc.street, addressLocality: loc.city, addressRegion: loc.state, postalCode: loc.zip, addressCountry: 'BR' },
    sameAs: [c.contact.instagramUrl].filter(Boolean),
    openingHoursSpecification: openingHours().flatMap((d) => d.ranges.map(([o, cl]) => ({ '@type': 'OpeningHoursSpecification', dayOfWeek: days[d.weekday], opens: o, closes: cl }))),
  };
  const canonical = config.appUrl + (urlPath === '/' ? '/' : urlPath.replace(/\/$/, ''));
  return [
    `<title>${escHtml(c.seo.title)}</title>`,
    `<meta name="description" content="${escHtml(c.seo.description)}">`,
    `<meta name="keywords" content="${escHtml(c.seo.keywords)}">`,
    `<link rel="canonical" href="${escHtml(canonical)}">`,
    `<meta name="theme-color" content="#0b0b0c">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:locale" content="pt_BR">`,
    `<meta property="og:site_name" content="${escHtml(c.brand.name)}">`,
    `<meta property="og:title" content="${escHtml(c.seo.title)}">`,
    `<meta property="og:description" content="${escHtml(c.seo.description)}">`,
    `<meta property="og:url" content="${escHtml(canonical)}">`,
    og ? `<meta property="og:image" content="${escHtml(og)}">` : '',
    `<meta name="twitter:card" content="${og ? 'summary_large_image' : 'summary'}">`,
    c.brand.logoUrl ? `<link rel="icon" href="${escHtml(c.brand.logoUrl)}">` : '',
    `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>`,
  ].filter(Boolean).join('\n    ');
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', 1);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (config.isProd) {
      res.setHeader('Content-Security-Policy', CSP);
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  app.use(express.json({ limit: '1mb' }));
  app.use(loadUser);

  app.use('/api/auth', sameOrigin, authRouter);
  app.use('/api/admin', sameOrigin, adminRouter);
  app.use('/api/public', (req, res, next) => (req.path.startsWith('/webhooks/') ? next() : sameOrigin(req, res, next)), publicRouter);
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));

  if (remoteStorage()) {
    // Na Vercel o vercel.json já repassa /uploads ao Storage; isto cobre o ambiente local
    app.use('/uploads', (req, res) => res.redirect(302, publicUrl(req.path.slice(1))));
  } else {
    fs.mkdirSync(config.uploadsDir, { recursive: true });
    app.use('/uploads', express.static(config.uploadsDir, {
      maxAge: '30d', immutable: true, index: false, dotfiles: 'deny',
      setHeaders: (res) => res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox"),
    }));
  }

  app.get('/robots.txt', (_req, res) => {
    res.type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\nDisallow: /carrinho\nDisallow: /checkout\nSitemap: ${config.appUrl}/sitemap.xml\n`);
  });

  app.get('/sitemap.xml', (_req, res) => {
    const urls = ['/', '/agendar', '/barber-shop', '/shop', '/privacidade'];
    for (const p of all("SELECT store, slug, updated_at FROM products WHERE active = 1")) urls.push(`/${p.store === 'barber' ? 'barber-shop' : 'shop'}/${p.slug}`);
    const body = urls.map((u) => `<url><loc>${escHtml(config.appUrl + u)}</loc></url>`).join('');
    res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${body}</urlset>`);
  });

  // Na Vercel o HTML vem embutido no bundle (INDEX_HTML); localmente, de dist/index.html
  const template = typeof INDEX_HTML === 'string' ? INDEX_HTML
    : fs.existsSync(path.join(distDir, 'index.html')) ? fs.readFileSync(path.join(distDir, 'index.html'), 'utf8') : null;
  if (template) {
    app.use(express.static(distDir, { index: false, maxAge: '7d', setHeaders: (res, p) => p.endsWith('.html') && res.setHeader('Cache-Control', 'no-cache') }));
    app.get(/.*/, (req, res) => {
      const isAdmin = req.path.startsWith('/admin');
      const head = isAdmin ? '<title>Painel administrativo</title>\n    <meta name="robots" content="noindex, nofollow">' : seoHead(req.path);
      res.setHeader('Cache-Control', 'no-cache');
      res.type('html').send(template.replace(/<title>.*?<\/title>/, '').replace('<!--seo-->', head));
    });
  }

  app.use(errorHandler);
  return app;
}

declare const INDEX_HTML: string | undefined;

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  // Em `npm run dev` o banco local sobe junto com a API: tenta por alguns segundos antes de desistir
  for (let i = 0; ; i++) {
    try { openDb(); break; } catch (e) {
      if (i >= 20) throw e;
      closeDb();
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);
    }
  }
  createApp().listen(config.port, () => {
    console.log(`API pronta em http://localhost:${config.port}`);
  });
}
