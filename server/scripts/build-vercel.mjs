// Empacota o servidor em api/index.mjs (função da Vercel) com o esquema SQL e o HTML do site embutidos,
// e prepara dist-vercel/ (arquivos estáticos sem index.html, para que as páginas passem pela função e recebam SEO).
// shortcut: o bundle é gerado localmente antes do deploy; ao ligar deploy automático pelo Git, mover isto para o build da Vercel.
import fs from 'node:fs';
import { build } from 'esbuild';

const html = fs.readFileSync('dist/index.html', 'utf8');
await build({
  entryPoints: ['server/vercel-entry.ts'],
  outfile: 'api/index.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  packages: 'external',
  define: {
    SCHEMA_SQL: JSON.stringify(fs.readFileSync('server/db/schema.sql', 'utf8')),
    INDEX_HTML: JSON.stringify(html),
  },
  banner: { js: '// Gerado por server/scripts/build-vercel.mjs — não edite.' },
});
fs.rmSync('dist-vercel', { recursive: true, force: true });
fs.cpSync('dist', 'dist-vercel', { recursive: true });
fs.rmSync('dist-vercel/index.html');
console.log('api/index.mjs e dist-vercel/ prontos.');
