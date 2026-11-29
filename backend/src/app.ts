import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env';
import { errorHandler, notFoundHandler } from './middleware';
import apiRouter from './routes';
import { getLanIpv4Addresses } from './utils';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: env.corsOrigins.length > 0 ? env.corsOrigins : true }));
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));

  if (env.nodeEnv !== 'test') {
    app.use(morgan('dev'));
  }

  const sendHealth = (_req: express.Request, res: express.Response) => {
    res.json({
      success: true,
      service: 'warrantywise-api',
      storageProvider: env.storageProvider,
      port: env.port,
      hosts: getLanIpv4Addresses(),
      timestamp: new Date().toISOString(),
    });
  };

  app.get('/health', sendHealth);
  app.get('/api/health', sendHealth);

  app.use('/api', apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
