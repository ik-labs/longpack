import { FastifyInstance } from 'fastify';
import fs from 'fs';
import path from 'path';
import { AnswerRequestSchema, AnswerResponseSchema } from '../schemas';
import { pack } from '../services/packer';
import { callJSON } from '../services/groqClient';
import { z } from 'zod';
import { config } from '../config';

const DefaultAnswerSchema = z.object({ answer: z.string() });

export default async function registerAnswer(app: FastifyInstance) {
  app.post('/answer', async (req, reply) => {
    const parsed = AnswerRequestSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    if (!config.groq.apiKey) {
      return reply.code(400).send({ error: 'GROQ_API_KEY is not set. Set it in your .env to call gpt-oss via Groq.' });
    }

    const budget = parsed.data.maxContextTokens || config.maxContextTokens;
    const packed = await pack({ messages: parsed.data.messages, maxContextTokens: budget });

    const system = config.answerMode === 'clarify'
      ? 'You are LongPack. Answer using ONLY the provided context. If the context is insufficient to answer, ask a single concise clarifying question instead of answering.'
      : 'You are LongPack. Answer using ONLY the provided context. If lacking info, say you do not know.';
    const prompt = `Context (JSON):\n${JSON.stringify(packed.items, null, 2)}\n\nTask: Provide a concise answer.`;

    let result: any;
    try {
      result = await callJSON<any>({
        system,
        user: prompt,
        jsonSchema: parsed.data.jsonSchema,
        zodSchema: parsed.data.jsonSchema ? undefined : DefaultAnswerSchema,
      });
    } catch (err: any) {
      const msg = String(err?.message || err);
      if (msg.includes('Invalid API Key') || msg.includes('Unauthorized') || err?.status === 401) {
        return reply.code(400).send({ error: 'Invalid or missing GROQ_API_KEY. Set a valid key in .env and retry.' });
      }
      return reply.code(500).send({ error: 'Model call failed', detail: msg });
    }

    const response = AnswerResponseSchema.parse({
      answer: typeof result.parsed?.answer === 'string' ? result.parsed.answer : JSON.stringify(result.parsed),
      tool: 'model',
      artifacts: {
        pack: packed,
        prompt: { system, user: prompt },
        validation: { repaired: result.repaired, validator: result.validator },
      },
    });

    // Demo-mode: persist artifacts to disk for audit
    if (config.modelProfile === 'demo') {
      try {
        const ts = new Date().toISOString().replace(/[:.]/g, '-');
        const dir = path.join(config.dataDir, 'artifacts', ts);
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, 'pack.json'), JSON.stringify(response.artifacts?.pack, null, 2));
        fs.writeFileSync(path.join(dir, 'prompt.json'), JSON.stringify(response.artifacts?.prompt, null, 2));
        fs.writeFileSync(path.join(dir, 'validation.json'), JSON.stringify(response.artifacts?.validation, null, 2));
        fs.writeFileSync(path.join(dir, 'answer.json'), JSON.stringify({ answer: response.answer, tool: response.tool }, null, 2));
      } catch (e) {
        // do not fail the request on artifact write errors
        app.log.warn({ err: String(e) }, 'Failed to write artifacts');
      }
    }

    return reply.send(response);
  });
}
