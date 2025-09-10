import dotenv from 'dotenv';
dotenv.config();

export type ModelProfile = 'dev' | 'demo';

export const config = {
  port: parseInt(process.env.PORT || '8787', 10),
  host: process.env.HOST || '0.0.0.0',
  groq: {
    baseURL: process.env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1',
    apiKey: process.env.GROQ_API_KEY || '',
  },
  modelProfile: (process.env.MODEL_PROFILE as ModelProfile) || 'dev',
  modelName: process.env.MODEL_NAME || process.env.MODEL || '',
  maxContextTokens: parseInt(process.env.MAX_CONTEXT_TOKENS || '24000', 10),
  seed: parseInt(process.env.SEED || '42', 10),
  dataDir: 'data',
  // Optional refinements
  answerMode: (process.env.ANSWER_MODE as 'strict' | 'clarify') || 'clarify',
  embeddingsEnabled: process.env.EMBEDDINGS_ENABLED === undefined ? true : process.env.EMBEDDINGS_ENABLED !== 'false',
  rerankerEnabled: process.env.RERANKER_ENABLED === 'true',
  rerankerTopK: parseInt(process.env.RERANKER_TOPK || '20', 10),
  lexicalWeight: parseFloat(process.env.LEXICAL_WEIGHT || '0'),
};

export type PolicyWeights = {
  recency: number;
  pinned: number;
  salience: number;
  semantic: number;
  dedup: number; // higher means stronger dedup penalty
  lexical?: number;
};

export const defaultPolicy: PolicyWeights = {
  recency: 1.0,
  pinned: 2.0,
  salience: 1.5,
  semantic: 1.2,
  dedup: 1.0,
  lexical: 0, // disabled by default; enable via policy or LEXICAL_WEIGHT
};
