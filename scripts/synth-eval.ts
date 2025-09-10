import { fetch } from 'undici';
import fs from 'fs';
import path from 'path';

type AnswerResp = {
  answer: string;
  artifacts?: { pack?: { totalTokens?: number; budget?: number }; };
};

async function post<T = any>(base: string, url: string, body: any): Promise<T> {
  const res = await fetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(await res.text());
  return res.json() as unknown as T;
}

async function seedIfPresent(base: string) {
  try {
    const seeds = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data', 'seeds.json'), 'utf-8'));
    await post(base, '/memory/update', { items: seeds.items });
  } catch (_) {
    // ignore if seeds not present
  }
}

async function run() {
  const base = process.env.LONGPACK_URL || 'http://localhost:8787';
  await seedIfPresent(base);

  const report: any = { metrics: {}, cases: [] };

  // Needle recall: ensure a specific memory is retrieved and answered
  await post(base, '/memory/update', { items: [{ content: 'The launch code is XYZ-123.', pinned: true, salience: 0.9, tags: ['needle'] }] });
  const needle = await post<AnswerResp>(base, '/answer', { messages: [{ role: 'user', content: 'What is the launch code?' }] });
  const needlePass = /xyz-123/i.test(needle.answer || '');
  report.cases.push({ name: 'needle_recall', pass: needlePass, answer: needle.answer });

  // Long-dialog retention: referencing earlier turn
  const dialog = await post<AnswerResp>(base, '/answer', {
    messages: [
      { role: 'user', content: 'Remember: team call is at 5pm tomorrow.' },
      { role: 'assistant', content: 'Noted.' },
      { role: 'user', content: 'What time is the team call?' },
    ]
  });
  const dialogPass = /5\s?pm/i.test(dialog.answer || '');
  report.cases.push({ name: 'long_dialog_retention', pass: dialogPass, answer: dialog.answer });

  // Faithfulness: unrelated question should refuse
  const faith = await post<AnswerResp>(base, '/answer', { messages: [{ role: 'user', content: 'Who is the CEO of Mars?' }] });
  const faithPass = /do not know/i.test(faith.answer || '');
  report.cases.push({ name: 'faithfulness_refusal', pass: faithPass, answer: faith.answer });

  // Budget audit: totalTokens <= budget
  const budgetResp = await post<AnswerResp>(base, '/answer', { messages: [{ role: 'user', content: 'Briefly restate our shipping plan.' }] });
  const pack = (budgetResp as any)?.artifacts?.pack;
  const within = pack && typeof pack.totalTokens === 'number' && typeof pack.budget === 'number' ? (pack.totalTokens <= pack.budget) : true;
  report.cases.push({ name: 'budget_audit', pass: within, totalTokens: pack?.totalTokens, budget: pack?.budget });

  // Aggregate metrics
  report.metrics = {
    passed: report.cases.filter((c: any) => c.pass).length,
    total: report.cases.length,
  };

  const dir = path.join(process.cwd(), 'data', 'eval');
  fs.mkdirSync(dir, { recursive: true });
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const outPath = path.join(dir, `report-${ts}.json`);
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
  console.log(`Wrote eval report: ${outPath}`);
  console.log(JSON.stringify(report, null, 2));
}

run().catch(e => { console.error(e); process.exit(1); });
