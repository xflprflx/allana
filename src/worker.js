// Guarda os áudios do jogo e o visual dos personagens no Workers KV.
// Precisa de: um KV ligado com o nome VOZES e um segredo chamado SENHA (8 caracteres ou mais).
const MAX = 2 * 1024 * 1024;
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

async function sameText(a, b) {
  const h = async t => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
  const [x, y] = await Promise.all([h(a), h(b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (!path.startsWith('/api/')) return env.ASSETS.fetch(request);
    if (!env.VOZES) return json({ error: 'sem-kv' }, 503);

    if (path === '/api/vozes' && request.method === 'GET') {
      const list = await env.VOZES.list({ prefix: 'voz:' });
      return json({ ids: list.keys.map(k => k.name.slice(4)) });
    }
    // Visual dos personagens: um único registro em JSON.
    const visual = path === '/api/visual';
    if (visual && request.method === 'GET') return json(JSON.parse(await env.VOZES.get('visual') || '{}'));
    const m = path.match(/^\/api\/voz\/([a-z0-9_]{3,30})$/);
    if (!m && !visual) return json({ error: 'nao-encontrado' }, 404);
    const key = visual ? 'visual' : 'voz:' + m[1];

    if (request.method === 'GET') {
      const data = await env.VOZES.get(key, 'arrayBuffer');
      if (!data) return json({ error: 'nao-encontrado' }, 404);
      return new Response(data, { headers: { 'content-type': 'application/octet-stream', 'cache-control': 'no-cache' } });
    }
    if (request.method !== 'PUT' && request.method !== 'DELETE') return json({ error: 'metodo' }, 405);

    // Só quem sabe a senha grava ou apaga.
    if (!env.SENHA || env.SENHA.length < 8) return json({ error: 'sem-senha' }, 503);
    let sent = '';
    try { sent = decodeURIComponent(request.headers.get('x-senha') || ''); } catch (e) {}
    if (!(await sameText(sent, env.SENHA))) return json({ error: 'senha' }, 401);

    if (request.method === 'DELETE') { await env.VOZES.delete(key); return json({ ok: true }); }
    if (visual) {
      const text = await request.text();
      let data = null;
      try { data = JSON.parse(text); } catch (e) {}
      if (text.length > 20000 || !data || typeof data.chars !== 'object') return json({ error: 'grande' }, 400);
      await env.VOZES.put(key, text);
      return json({ ok: true });
    }
    if (Number(request.headers.get('content-length') || 0) > MAX) return json({ error: 'grande' }, 413);
    const body = await request.arrayBuffer();
    if (!body.byteLength || body.byteLength > MAX) return json({ error: 'grande' }, 413);
    await env.VOZES.put(key, body);
    return json({ ok: true });
  }
};
