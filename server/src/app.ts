import express from 'express';
import cors from 'cors';
import { env } from './config/env';
import { notFound, errorHandler } from './middleware/errorHandler';
import authRoutes from './routes/auth';
import accountRoutes from './routes/accounts';
import transactionRoutes from './routes/transactions';
import budgetRoutes from './routes/budgets';
import goalRoutes from './routes/goals';
import billRoutes from './routes/bills';
import reportRoutes from './routes/reports';
import insightRoutes from './routes/insights';
import categoryRoutes from './routes/categories';
import dashboardRoutes from './routes/dashboard';
import settingsRoutes from './routes/settings';
import featureRoutes from './routes/features';
import copilotRoutes from './routes/copilot';
import searchRoutes from './routes/search';
import recurringRoutes from './routes/recurring';

/** Builds the Express app without listening (so tests can mount it). */
export function createApp() {
  const app = express();
  app.use(cors({ origin: env.clientOrigins }));
  // 3 MB leaves room for a base64 receipt photo (capped at 2 MB
  // decoded, client-compressed well below that in practice).
  app.use(express.json({ limit: '3mb' }));

  app.get(['/health', '/api/health'], (_req, res) => {
    res.json({ status: 'ok', service: 'fintrack-api', time: new Date().toISOString() });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/accounts', accountRoutes);
  app.use('/api/transactions', transactionRoutes);
  app.use('/api/budgets', budgetRoutes);
  app.use('/api/goals', goalRoutes);
  app.use('/api/bills', billRoutes);
  app.use('/api/reports', reportRoutes);
  app.use('/api/insights', insightRoutes);
  app.use('/api/categories', categoryRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/settings', settingsRoutes);
  app.use('/api/copilot', copilotRoutes);
  app.use('/api/search', searchRoutes);
  app.use('/api/recurring', recurringRoutes);
  app.use('/api', featureRoutes);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
