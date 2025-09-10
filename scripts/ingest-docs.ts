import fs from 'fs';
import path from 'path';
import { fetch } from 'undici';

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
    // try to cut at paragraph end
    const lastBreak = slice.lastIndexOf('\n\n');
    if (lastBreak > chunkSize * 0.6) slice = slice.slice(0, lastBreak);
    chunks.push(slice.trim());
    if (end >= text.length) break;
    i += Math.max(1, slice.length - overlap);
  }
  return chunks.filter(Boolean);
}

async function post<T = any>(base: string, url: string, body: any): Promise<T> {
  const res = await fetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(await res.text());
  return res.json() as unknown as T;
}

async function main() {
  const base = process.env.LONGPACK_URL || 'http://localhost:8787';
  const roots = process.argv.slice(2);
  const searchRoots = roots.length ? roots : ['docs'];
  const files: string[] = [];
  const exts = new Set(['.md', '.txt']);
  for (const r of searchRoots) listFilesRecursive(r, exts, files);
  if (files.length === 0) {
    console.log('No files found to ingest. Pass a directory, e.g.:\n  npm run ingest-docs -- docs');
    return;
  }

  console.log('Ingesting files:', files);
  for (const f of files) {
    const raw = fs.readFileSync(f, 'utf-8');
    const chunks = chunkText(raw);
    const rel = path.relative(process.cwd(), f);
    const items = chunks.map((c) => ({
      content: `Source: ${rel}\n\n${c}`,
      pinned: false,
      salience: 0.5,
      tags: ['ingested', rel],
    }));
    const out = await post<{ ids?: string[] }>(base, '/memory/update', { items });
    console.log(`Ingested ${chunks.length} chunks from ${rel}. IDs:`, Array.isArray(out?.ids) ? out.ids.slice(0, 2) : [], '...');
  }

  console.log('Done. You can now /pack or /answer with queries against the ingested docs.');
}

main().catch((e) => { console.error(e); process.exit(1); });
