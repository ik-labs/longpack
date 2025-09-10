import Fastify from 'fastify';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import path from 'path';
import { config } from './config';
import registerPack from './routes/pack';
import registerAnswer from './routes/answer';
import registerMemory from './routes/memory';
import registerPolicy from './routes/policy';

async function buildServer() {
  const app = Fastify({ logger: { transport: { target: 'pino-pretty' } } });
  await app.register(cors, { origin: true });
  await app.register(fastifyStatic, { root: path.join(process.cwd(), 'public') });

  app.get('/health', async () => ({
    ok: true,
    profile: config.modelProfile,
    model: (config.modelName && config.modelName.trim().length > 0) ? config.modelName : 'openai/gpt-oss-20b',
  }));

  await registerPack(app);
  await registerAnswer(app);
  await registerMemory(app);
  await registerPolicy(app);

  return app;
}

buildServer()
  .then(app => app.listen({ host: config.host, port: config.port }))
  .then(addr => console.log(`LongPack server listening on ${config.host}:${config.port}`))
  .catch(err => { console.error(err); process.exit(1); });
