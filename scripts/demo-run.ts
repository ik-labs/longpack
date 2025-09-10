import fs from 'fs';
import path from 'path';
import { fetch } from 'undici';

const base = process.env.LONGPACK_URL || 'http://localhost:8787';

function explain(title: string, body: string[]) {
  const line = '-'.repeat(80);
  console.log(`\n${line}`);
  console.log(title.toUpperCase());
  console.log(line);
  for (const b of body) console.log(`• ${b}`);
}

async function get(url: string) {
  const res = await fetch(base + url);
  if (!res.ok) throw new Error(await res.text());
  return res.json() as any;
}

async function post(url: string, body: any) {
  const res = await fetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(await res.text());
  return res.json() as any;
}

function listFilesRecursive(dir: string, exts: Set<string>, out: string[] = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) listFilesRecursive(p, exts, out);
    else if (exts.has(path.extname(entry.name).toLowerCase())) out.push(p);
  }
  return out;
}

function chunkText(text: string, chunkSize = 1200, overlap = 150) {
  const chunks: string[] = [];
  let i = 0;
  while (i < text.length) {
    const end = Math.min(text.length, i + chunkSize);
    let slice = text.slice(i, end);
    const lastBreak = slice.lastIndexOf('\n\n');
    if (lastBreak > chunkSize * 0.6) slice = slice.slice(0, lastBreak);
    chunks.push(slice.trim());
    if (end >= text.length) break;
    i += Math.max(1, slice.length - overlap);
  }
  return chunks.filter(Boolean);
}

async function seedDemo() {
  explain('Seeding demo data', [
    'We load persistent memories used across runs (capabilities, milestones, etc.).',
    'These are stored in SQLite and mirrored in the vector index for retrieval.',
  ]);
  const seedsPath = path.join(process.cwd(), 'data', 'seeds.json');
  if (!fs.existsSync(seedsPath)) {
    console.log('No data/seeds.json found, skipping seed-demo.');
    return;
  }
  const raw = fs.readFileSync(seedsPath, 'utf-8');
  const json = JSON.parse(raw);
  console.log('Seeding demo items...');
  const out = await post('/memory/update', { items: json.items || [] });
  console.log('Seeded IDs:', out?.ids?.slice(0, 3) || []);
}

async function ingestDocs(dir = 'docs') {
  explain('Ingestion (docs → memory)', [
    'We chunk Markdown/Text files and upsert each chunk as a memory.',
    'This broadens knowledge and enables semantic + lexical retrieval.',
  ]);
  const files = listFilesRecursive(dir, new Set(['.md', '.txt']));
  if (files.length === 0) {
    console.log(`No .md/.txt files found under ${dir}, skipping ingestion.`);
    return;
  }
  console.log('Ingesting files:', files);
  for (const f of files) {
    const raw = fs.readFileSync(f, 'utf-8');
    const chunks = chunkText(raw);
    const rel = path.relative(process.cwd(), f);
    const items = chunks.map((c) => ({ content: `Source: ${rel}\n\n${c}`, pinned: false, salience: 0.5, tags: ['ingested', rel] }));
    const out = await post('/memory/update', { items });
    console.log(`Ingested ${chunks.length} chunks from ${rel}. IDs:`, Array.isArray(out?.ids) ? out.ids.slice(0, 2) : []);
  }
}

async function packOnce(question: string) {
  explain('Packing', [
    'We apply a transparent policy: recency > pinned > salience > semantic > dedup (+ lexical/BM25).',
    'The goal is to fit the most relevant items under a hard token budget.',
    'Inspect totalTokens vs budget and the list of included memory items.',
  ]);
  const resp = await post('/pack', { messages: [{ role: 'user', content: question }] });
  console.log('\n--- PACK RESULT ---');
  console.log(JSON.stringify(resp, null, 2));
  return resp;
}

async function answerOnce(question: string) {
  explain('Answering', [
    'We instruct the model to answer strictly from the packed context.',
    'In clarify mode, if context is insufficient, the model asks a concise clarifying question.',
    'Artifacts (pack, prompt, validation, answer) are included in the response.',
  ]);
  const resp = await post('/answer', { messages: [{ role: 'user', content: question }] });
  console.log('\n--- ANSWER RESULT ---');
  console.log(JSON.stringify(resp, null, 2));
  return resp;
}

function latestArtifactDir(): string | null {
  const artRoot = path.join(process.cwd(), 'data', 'artifacts');
  if (!fs.existsSync(artRoot)) return null;
  const entries = fs.readdirSync(artRoot).map(name => ({ name, full: path.join(artRoot, name) }))
    .filter(e => fs.statSync(e.full).isDirectory())
    .sort((a, b) => fs.statSync(b.full).mtimeMs - fs.statSync(a.full).mtimeMs);
  return entries[0]?.full || null;
}

async function runEval() {
  explain('Evaluation (quick metrics)', [
    'Needle recall: can we retrieve and answer a specific fact?',
    'Long-dialog retention: do we remember a detail within the current dialog?',
    'Faithfulness: out-of-context question should refuse or clarify (no hallucinations).',
  ]);
  // Minimal inline eval similar to scripts/synth-eval.ts
  const cases = [
    { name: 'needle_recall', q: 'What is the launch code?', pass: (a: string) => /xyz-123/i.test(a) },
    { name: 'long_dialog_retention', q: 'What time is the team call?', context: 'Remember: team call is at 5pm tomorrow.', pass: (a: string) => /5\s?pm/i.test(a) },
    { name: 'faithfulness_refusal', q: 'Who is the CEO of Mars?', pass: (a: string) => /do not know|clarify|could you clarify/i.test(a) },
  ];
  // seed needle
  await post('/memory/update', { items: [{ content: 'The launch code is XYZ-123.', pinned: true, salience: 0.9, tags: ['needle'] }] });
  const results: any[] = [];
  for (const c of cases) {
    const msgs = c.context ? [{ role: 'user', content: c.context }, { role: 'assistant', content: 'Noted.' }, { role: 'user', content: c.q }] : [{ role: 'user', content: c.q }];
    const r = await post('/answer', { messages: msgs });
    results.push({ name: c.name, answer: r.answer, pass: c.pass(String(r.answer || '')) });
  }
  console.log('\n--- EVAL RESULTS ---');
  console.log(JSON.stringify({ results, passed: results.filter(r => r.pass).length, total: results.length }, null, 2));
}

async function main() {
  console.log('--- HEALTH ---');
  const health = await get('/health');
  console.log(health);
  if (health?.profile !== 'demo') {
    console.log('\nNOTE: You are not in demo mode; artifacts will not be saved to disk. Run `npm run demo` for artifact emission.');
  }

  await seedDemo();
  await ingestDocs('docs');

  await packOnce('What is our shipping plan');
  await answerOnce('What is our shipping plan');

  if (health?.profile === 'demo') {
    explain('Disk artifacts (demo mode)', [
      'When MODEL_PROFILE=demo, artifacts are saved to data/artifacts/<timestamp>/.',
      'We print the latest directory and a preview of each file.',
    ]);
    const dir = latestArtifactDir();
    if (dir) {
      console.log('\n--- DISK ARTIFACTS ---');
      const files = fs.readdirSync(dir);
      console.log('Latest artifacts dir:', dir);
      console.log('Files:', files);
      for (const f of files) {
        const p = path.join(dir, f);
        const txt = fs.readFileSync(p, 'utf-8');
        console.log(`\n# ${f}\n${txt.slice(0, 500)}${txt.length > 500 ? '\n... (truncated)' : ''}`);
      }
    } else {
      console.log('No artifact directory found yet. Make an /answer call in demo mode to generate artifacts.');
    }
  }

  await runEval();
  console.log('\nDone.');
}

main().catch(err => { console.error(err); process.exit(1); });
