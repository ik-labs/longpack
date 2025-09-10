import { readFile } from 'fs/promises';
import path from 'path';
import { fetch } from 'undici';

async function main() {
  const base = process.env.LONGPACK_URL || 'http://localhost:8787';
  const seedsPath = path.join(process.cwd(), 'data', 'seeds.json');
  const raw = await readFile(seedsPath, 'utf-8');
  const json = JSON.parse(raw);
  if (!json.items || !Array.isArray(json.items)) throw new Error('seeds.json must have an "items" array');

  const res = await fetch(base + '/memory/update', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items: json.items }),
  });
  if (!res.ok) throw new Error(await res.text());
  const out = await res.json() as any;
  console.log('Seeded items. IDs:', out.ids);
}

main().catch(err => { console.error(err); process.exit(1); });
