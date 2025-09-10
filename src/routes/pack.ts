import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { PackRequestSchema, PackResponseSchema } from '../schemas';
import { pack } from '../services/packer';
import { config } from '../config';

export default async function registerPack(app: FastifyInstance) {
  app.post('/pack', async (req: FastifyRequest, reply: FastifyReply) => {
    const parsed = PackRequestSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    const budget = parsed.data.maxContextTokens || config.maxContextTokens;
    const result = await pack({ ...parsed.data, maxContextTokens: budget });
    const resp = PackResponseSchema.parse(result);
    return reply.send(resp);
  });
}
