import { pipeline, env } from '@xenova/transformers';

env.allowLocalModels = true;

type Embedder = (texts: string[]) => Promise<number[][]>;
let embedderPromise: Promise<Embedder> | null = null;

export async function getEmbedder(): Promise<Embedder> {
  if (!embedderPromise) {
    embedderPromise = (async () => {
      const pipe = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2');
      return async (texts: string[]): Promise<number[][]> => {
        const vectors: number[][] = [];
        for (const t of texts) {
          const output = await pipe(t, { pooling: 'mean', normalize: true }) as any;
          const arr = Array.from(output.data as Float32Array);
          vectors.push(arr);
        }
        return vectors;
      };
    })();
  }
  return embedderPromise;
}

export function cosine(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) + 1e-8);
}
