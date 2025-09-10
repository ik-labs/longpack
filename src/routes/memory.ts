import { FastifyInstance } from 'fastify';
import { RetrieveMemorySchema, StoreMemorySchema } from '../schemas';
import { upsertMemories, retrieveMemories } from '../services/sqliteStore';
import { upsertDocs } from '../services/vectorStore';

export default async function registerMemory(app: FastifyInstance) {
  app.post('/memory/update', async (req, reply) => {
    const parsed = StoreMemorySchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    const ids = upsertMemories(parsed.data.items);
    // also upsert to vector index
    await upsertDocs(parsed.data.items.map((it, i) => ({ id: ids[i] || it.id || String(i), text: it.content, meta: it.metadata })));
    return reply.send({ ids });
  });

  app.post('/memory/retrieve', async (req, reply) => {
    const parsed = RetrieveMemorySchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    const items = retrieveMemories({ query: parsed.data.query, limit: parsed.data.limit, tags: parsed.data.tags });
    return reply.send({ items });
  });
}
