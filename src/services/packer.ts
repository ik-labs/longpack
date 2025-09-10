import { approxTokens } from './tokenizer';
import { MemoryItem, Message, PackedItem, PackRequest } from '../schemas';
import { config, defaultPolicy, PolicyWeights } from '../config';
import { getAllMemories } from './sqliteStore';
import { search as vectorSearch } from './vectorStore';
import { getReranker } from './reranker';
import { bm25ScoresNormalized } from './bm25';

function scoreMemory(m: MemoryItem, q: string, idx: number, weights: PolicyWeights): number {
  let s = 0;
  if (m.pinned) s += weights.pinned;
  s += (m.salience || 0) * weights.salience;
  // recency via updatedAt; idx as fallback
  const rec = m.updatedAt ? (Date.now() - m.updatedAt) : idx;
  s += (1 / Math.max(1, rec)) * weights.recency;
  // semantic comes via vector search score injected into metadata.score (0..1)
  const sem = (m.metadata as any)?.score || 0;
  s += sem * weights.semantic;
  // lexical score (0..1) if present
  const lex = (m.metadata as any)?.lex || 0;
  const lexW = (weights.lexical ?? 0) + (config.lexicalWeight || 0);
  s += lex * lexW;
  return s;
}

function dedupContent(items: PackedItem[], weight: number): PackedItem[] {
  const seen = new Set<string>();
  const out: PackedItem[] = [];
  for (const it of items) {
    const sig = it.content.slice(0, 80);
    if (seen.has(sig)) continue; // strong dedup
    seen.add(sig);
    out.push(it);
  }
  return out;
}

function tokenize(text: string): string[] {
  return (text || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/g)
    .filter(Boolean);
}

function lexicalSim(query: string, text: string): number {
  const q = new Set(tokenize(query));
  if (q.size === 0) return 0;
  const t = new Set(tokenize(text));
  let overlap = 0;
  q.forEach(tok => { if (t.has(tok)) overlap++; });
  return overlap / q.size; // simple coverage ratio
}

export async function pack(req: PackRequest, policy?: Partial<PolicyWeights>): Promise<{ items: PackedItem[], budget: number, totalTokens: number }>{
  const weights: PolicyWeights = { ...defaultPolicy, lexical: config.lexicalWeight, ...(policy || {}) } as PolicyWeights;
  const budget = req.maxContextTokens || 24000;
  const q = req.messages.map(m => `${m.role}: ${m.content}`).join('\n');

  // retrieve memories: start with vector search if query present
  const memories = getAllMemories();
  const vectorHits = (q && config.embeddingsEnabled) ? await vectorSearch(q, 50) : [];
  const vectorIds = new Set(vectorHits.map(v => v.id));

  // Precompute BM25 scores for all memories
  const bm25Array = q ? bm25ScoresNormalized(q, memories.map(m => m.content)) : new Array(memories.length).fill(0);

  const memWithSemantic: MemoryItem[] = memories.map((m, idx) => {
    const vhit = vectorHits.find(v => v.id === m.id);
    const baseMeta = { ...(m.metadata || {}) } as any;
    if (vhit) baseMeta.score = (vhit.meta as any)?.score || 0;
    // Use BM25 as lexical signal
    baseMeta.lex = bm25Array[idx] || 0;
    return { ...m, metadata: baseMeta };
  });

  let scored = memWithSemantic
    .map((m, i) => ({ m, s: scoreMemory(m, q, i, weights) }))
    .sort((a, b) => b.s - a.s)
    .map(({ m, s }) => ({
      type: 'memory' as const,
      id: m.id,
      content: m.content,
      tokens: approxTokens(m.content),
      score: s,
    }));

  // Optional rerank with cross-encoder
  if (config.rerankerEnabled && scored.length > 0) {
    const reranker = await getReranker();
    if (reranker) {
      const topK = Math.min(config.rerankerTopK, scored.length);
      const docs = scored.slice(0, topK).map(it => it.content);
      try {
        const rerankScores = await reranker(q, docs);
        for (let i = 0; i < topK; i++) {
          // blend reranker score by replacing or adding small boost
          scored[i].score = (scored[i].score || 0) + (rerankScores[i] || 0);
        }
        scored = scored.sort((a, b) => (b.score || 0) - (a.score || 0));
      } catch {
        // ignore rerank failures
      }
    }
  }

  // Convert messages to items with recency ordering preserved
  const messageItems: PackedItem[] = req.messages.map((msg) => ({
    type: 'message',
    role: msg.role,
    content: msg.content,
    tokens: approxTokens(msg.content),
  }));

  // Merge: messages always included first, then memory by score respecting budget
  const items: PackedItem[] = [];
  let totalTokens = 0;
  for (const it of messageItems) {
    totalTokens += it.tokens;
    items.push(it);
  }

  const deduped = dedupContent(scored, weights.dedup);
  for (const it of deduped) {
    if (totalTokens + it.tokens > budget) break;
    totalTokens += it.tokens;
    items.push(it);
  }

  return { items, budget, totalTokens };
}
