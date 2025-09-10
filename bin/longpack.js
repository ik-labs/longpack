#!/usr/bin/env node
/* eslint-disable no-console */
const { fetch } = require('undici');

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const base = process.env.LONGPACK_URL || 'http://localhost:8787';

  if (cmd === 'pack') {
    const text = rest.join(' ') || 'hello world';
    const res = await fetch(base + '/pack', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: [{ role: 'user', content: text }] }) });
    const json = await res.json();
    console.log(JSON.stringify(json, null, 2));
    return;
  }
  if (cmd === 'answer') {
    const text = rest.join(' ') || 'hello world';
    const res = await fetch(base + '/answer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: [{ role: 'user', content: text }] }) });
    const json = await res.json();
    console.log(JSON.stringify(json, null, 2));
    return;
  }

  console.log('Usage: longpack <pack|answer> <text>');
}

main().catch(e => { console.error(e); process.exit(1); });
