import express from 'express';
import cors from 'cors';
import { env } from './config/env';
import { errorHandler } from './middlewares/error.middleware';
import { UPLOADS_DIR, IS_SERVERLESS } from './middlewares/upload.middleware';
import { authRouter } from './routes/auth.routes';
import { webhookRouter } from './routes/webhook.routes';
import { ticketsRouter } from './routes/tickets.routes';
import { contactsRouter } from './routes/contacts.routes';
import { sectorsRouter } from './routes/sectors.routes';
import { usersRouter } from './routes/users.routes';
import { quickRepliesRouter } from './routes/quickReplies.routes';
import { instanceRouter } from './routes/instance.routes';
import { automationRouter } from './routes/automation.routes';
import { analyticsRouter } from './routes/analytics.routes';
import { pipelineRouter } from './routes/pipeline.routes';

export function createApp() {
  const app = express();

  const allowedOrigins = env.frontendUrl
    .split(',')
    .map((u) => u.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes('*')) {
          callback(null, true);
          return;
        }
        const normalized = origin.replace(/\/+$/, '');
        if (allowedOrigins.includes(normalized)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '10mb' }));
  if (!IS_SERVERLESS) {
    app.use('/uploads', express.static(UPLOADS_DIR));
  }

  app.get(['/', '/api', '/api/index'], (_req, res) => {
    res.json({
      status: 'ok',
      service: 'crm-conversacional-backend',
      serverless: IS_SERVERLESS,
      health: '/api/health',
    });
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'crm-conversacional-backend',
      serverless: IS_SERVERLESS,
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/webhooks', webhookRouter);
  app.use('/api/tickets', ticketsRouter);
  app.use('/api/contacts', contactsRouter);
  app.use('/api/sectors', sectorsRouter);
  app.use('/api/users', usersRouter);
  app.use('/api/quick-replies', quickRepliesRouter);
  app.use('/api/instance', instanceRouter);
  app.use('/api/automation', automationRouter);
  app.use('/api/analytics', analyticsRouter);
  app.use('/api/pipeline', pipelineRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: 'Rota não encontrada.' });
  });

  app.use(errorHandler);

  return app;
}
