import express from 'express';
import cors from 'cors';
import { authRouter } from './routes/auth.js';
import { missionsRouter } from './routes/missions.js';
import { progressRouter } from './routes/progress.js';
import { errorHandler } from './middleware/errorHandler.js';

/**
 * Builds the Express app. Kept free of `listen` so tests can import it.
 */
export function createApp() {
  const app = express();

  app.use(cors({ origin: '*', credentials: true }));
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/missions', missionsRouter);
  app.use('/api/progress', progressRouter);

  app.use(errorHandler);

  return app;
}
