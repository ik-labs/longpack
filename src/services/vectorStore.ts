import fs from 'fs';
import path from 'path';
import { config } from '../config';
import { getEmbedder, cosine } from './embeddings';

export type VectorDoc = {
  id: string;
  text: string;
  meta?: Record<string, any>;
  vector?: number[];
};

type Index = { docs: VectorDoc[] };

const INDEX_PATH = path.join(config.dataDir, 'index.json');

function ensureDataDir() {
  if (!fs.existsSync(config.dataDir)) fs.mkdirSync(config.dataDir, { recursive: true });
}

function readIndex(): Index {
  ensureDataDir();
  if (!fs.existsSync(INDEX_PATH)) return { docs: [] };
  const raw = fs.readFileSync(INDEX_PATH, 'utf-8');
  return JSON.parse(raw);
}

function writeIndex(idx: Index) {
  ensureDataDir();
  fs.writeFileSync(INDEX_PATH, JSON.stringify(idx, null, 2));
}

export async function upsertDocs(docs: VectorDoc[]) {
  const idx = readIndex();
  const embed = await getEmbedder();
  const texts = docs.map(d => d.text);
  const vecs = await embed(texts);
  const map = new Map(idx.docs.map(d => [d.id, d] as const));
  docs.forEach((d, i) => {
    map.set(d.id, { ...d, vector: vecs[i] });
  });
  writeIndex({ docs: Array.from(map.values()) });
}

export async function search(query: string, k = 10): Promise<VectorDoc[]> {
  const idx = readIndex();
  if (idx.docs.length === 0) return [];
  const embed = await getEmbedder();
  const [qv] = await embed([query]);
  const scored = idx.docs.map(d => ({ d, score: d.vector ? cosine(d.vector, qv) : 0 }));
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, k).map(s => ({ ...s.d, meta: { ...(s.d.meta || {}), score: s.score } }));
}
