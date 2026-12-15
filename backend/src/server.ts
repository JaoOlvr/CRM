import http from 'http';
import { createApp } from './app';
import { env } from './config/env';
import { initSocket } from './lib/socket';

const app = createApp();
const httpServer = http.createServer(app);

initSocket(httpServer);

httpServer.listen(env.port, () => {
  console.log(`🚀 Backend CRM Conversacional rodando em http://localhost:${env.port}`);
  console.log(`📡 Webhook Evolution API: http://localhost:${env.port}/api/webhooks/evolution`);
});
