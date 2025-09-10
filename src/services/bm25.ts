function tokenize(text: string): string[] {
  return (text || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/g)
    .filter(Boolean);
}

export function bm25Scores(query: string, docs: string[], k1 = 1.2, b = 0.75): number[] {
  const qTokens = tokenize(query);
  if (qTokens.length === 0 || docs.length === 0) return new Array(docs.length).fill(0);

  const docTokens: string[][] = docs.map(d => tokenize(d));
  const docLens = docTokens.map(toks => toks.length || 1);
  const avgdl = docLens.reduce((a, b) => a + b, 0) / docLens.length;

  // Document frequencies for query terms
  const df: Record<string, number> = {};
  const terms = Array.from(new Set(qTokens));
  for (const t of terms) {
    let count = 0;
    for (const toks of docTokens) {
      if (toks.includes(t)) count++;
    }
    df[t] = count;
  }

  // IDF
  const N = docs.length;
  const idf: Record<string, number> = {};
  for (const t of terms) {
    const n_t = Math.max(1, df[t] || 0);
    idf[t] = Math.log(1 + (N - n_t + 0.5) / (n_t + 0.5));
  }

  // Term frequencies per doc
  const tfs: Array<Record<string, number>> = docTokens.map(toks => {
    const tf: Record<string, number> = {};
    for (const tok of toks) tf[tok] = (tf[tok] || 0) + 1;
    return tf;
  });

  const scores = new Array(docs.length).fill(0);
  for (let i = 0; i < docs.length; i++) {
    const dl = docLens[i];
    const tf = tfs[i];
    let s = 0;
    for (const t of terms) {
      const f = tf[t] || 0;
      if (!f) continue;
      const denom = f + k1 * (1 - b + b * (dl / avgdl));
      s += idf[t] * ((f * (k1 + 1)) / denom);
    }
    scores[i] = s;
  }
  return scores;
}

export function bm25ScoresNormalized(query: string, docs: string[], k1 = 1.2, b = 0.75): number[] {
  const raw = bm25Scores(query, docs, k1, b);
  const max = Math.max(...raw, 0.00001);
  return raw.map(x => x / max);
}
