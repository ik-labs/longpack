import { FastifyInstance } from 'fastify';
import { UpdatePolicySchema } from '../schemas';
import { updatePolicy, readPolicy } from '../services/sqliteStore';

export default async function registerPolicy(app: FastifyInstance) {
  app.post('/policy/update', async (req, reply) => {
    const parsed = UpdatePolicySchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    updatePolicy(parsed.data);
    const cur = readPolicy();
    return reply.send({ policy: cur });
  });

  app.get('/policy', async (_req, reply) => {
    const cur = readPolicy();
    return reply.send({ policy: cur });
  });
}
