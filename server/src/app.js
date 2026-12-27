import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { getAllowedOrigins } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import healthRoutes from './routes/healthRoutes.js';
import authRoutes from './routes/authRoutes.js';
import matchRoutes from './routes/matchRoutes.js';
import predictionRoutes from './routes/predictionRoutes.js';
import chatRoutes from './routes/chatRoutes.js';
import askRoutes from './routes/askRoutes.js';
import adminRoutes from './routes/adminRoutes.js';

export function createApp() {
  const app = express();
  const allowedOrigins = getAllowedOrigins();

  app.disable('x-powered-by');
  app.use(helmet({ crossOriginResourcePolicy: false }));
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error('CORS origin not allowed'));
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '256kb' }));

  app.use('/api', healthRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/matches', matchRoutes);
  app.use('/api/matches', predictionRoutes);
  app.use('/api/matches', chatRoutes);
  app.use('/api/matches', askRoutes);
  app.use('/api/matches', adminRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

