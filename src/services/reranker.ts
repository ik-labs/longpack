import { pipeline, env } from '@xenova/transformers';

env.allowLocalModels = true;

let ready: Promise<((query: string, docs: string[]) => Promise<number[]>) | null> | null = null;

export async function getReranker(): Promise<((query: string, docs: string[]) => Promise<number[]>) | null> {
  if (!ready) {
    ready = (async () => {
      try {
        // Try to load a cross-encoder reranker. If unavailable, return null.
        // Common options: 'Xenova/bge-reranker-base' or 'Xenova/ms-marco-MiniLM-L-6-v2'
        const modelId = 'Xenova/bge-reranker-base';
        const pipe = await pipeline('text-classification', modelId);
        return async (query: string, docs: string[]) => {
          const scores: number[] = [];
          for (const d of docs) {
            const out = await pipe(`${query} [SEP] ${d}`, { topk: 1 }) as any;
            // Normalize score to [0,1] if necessary
            const s = Array.isArray(out) && out[0]?.score != null ? Number(out[0].score) : 0;
            scores.push(s);
          }
          return scores;
        };
      } catch {
        return null;
      }
    })();
  }
  return ready;
}
