async function post(path, body) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

const out = document.getElementById('out');
const input = document.getElementById('input');

document.getElementById('btn-pack').onclick = async (e) => {
  const btn = e.currentTarget;
  btn.disabled = true;
  out.textContent = 'Packing...';
  try {
    const resp = await post('/pack', { messages: [{ role: 'user', content: input.value }] });
    out.textContent = JSON.stringify(resp, null, 2);
  } catch (err) {
    out.textContent = `Error: ${err?.message || err}`;
  } finally {
    btn.disabled = false;
  }
};

document.getElementById('btn-answer').onclick = async (e) => {
  const btn = e.currentTarget;
  btn.disabled = true;
  out.textContent = 'Answering...';
  try {
    const resp = await post('/answer', { messages: [{ role: 'user', content: input.value }] });
    out.textContent = JSON.stringify(resp, null, 2);
  } catch (err) {
    out.textContent = `Error: ${err?.message || err}`;
  } finally {
    btn.disabled = false;
  }
};
