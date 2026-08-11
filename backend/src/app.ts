import express from 'express';
import cors from 'cors';
import { authRouter } from './routes/auth.js';
import { storiesRouter } from './routes/stories.js';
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
  app.use('/api/stories', storiesRouter);

  app.use(errorHandler);

  return app;
}
