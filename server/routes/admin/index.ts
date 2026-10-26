import { Router } from 'express';
import { requireAuth } from '../../lib/auth.ts';
import { appointmentsRouter } from './appointments.ts';
import { catalogRouter } from './catalog.ts';
import { dashboardRouter } from './dashboard.ts';
import { financeRouter } from './finance.ts';
import { settingsRouter } from './settings.ts';
import { siteRouter } from './site.ts';
import { storeRouter } from './store.ts';

/** Todas as rotas administrativas exigem sessão válida; cada uma verifica sua própria permissão. */
export const adminRouter = Router();
adminRouter.use(requireAuth);
adminRouter.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
adminRouter.use(dashboardRouter, appointmentsRouter, catalogRouter, siteRouter, storeRouter, financeRouter, settingsRouter);
