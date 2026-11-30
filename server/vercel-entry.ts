// Entrada da função serverless da Vercel (empacotada em api/index.mjs por `npm run build:vercel`).
import { openDb } from './db/index.ts';
import { createApp } from './index.ts';

openDb();
export default createApp();
