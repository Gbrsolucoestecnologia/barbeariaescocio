/**
 * Postgres local embutido (PGlite) para desenvolvimento offline e testes — sem instalar nada.
 *   tsx server/scripts/pglite-server.ts [porta] [pasta-de-dados]
 * Sem pasta, o banco fica só em memória. Conecte com DATABASE_URL=postgres://postgres@127.0.0.1:<porta>/postgres
 */
import { PGlite } from '@electric-sql/pglite';
import { citext } from '@electric-sql/pglite/contrib/citext';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const port = Number(process.argv[2] || 54329);
const dataDir = process.argv[3];
const db = await PGlite.create(dataDir ? { dataDir, extensions: { citext } } : { extensions: { citext } });
const server = new PGLiteSocketServer({ db, port, host: '127.0.0.1', maxConnections: 10 });
await server.start();
console.log(`PGLITE_READY postgres://postgres@127.0.0.1:${port}/postgres`);
const stop = async () => { await server.stop(); await db.close(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
