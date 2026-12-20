// Tally 实时通知接收口：验签后触发 Tally 同步工作流，建 Issue 逻辑仍在工作流里。
// 需要 Cloudflare Secret：TALLY_SIGNING_SECRET、GITHUB_DISPATCH_TOKEN
// 可选变量：GITHUB_REPO，默认 kanpianer/pllm.taly
async function hmacBase64(secret, text) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(sig)));
}

export async function onRequestPost({ request, env }) {
  if (!env.TALLY_SIGNING_SECRET || !env.GITHUB_DISPATCH_TOKEN) {
    return new Response('not configured', { status: 503 });
  }
  const payload = await request.json().catch(() => null);
  if (!payload || payload.eventType !== 'FORM_RESPONSE') {
    return new Response('ignored', { status: 200 });
  }
  const expected = await hmacBase64(env.TALLY_SIGNING_SECRET, JSON.stringify(payload));
  if (request.headers.get('tally-signature') !== expected) {
    return new Response('bad signature', { status: 401 });
  }
  const repo = env.GITHUB_REPO || 'kanpianer/pllm.taly';
  const res = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/tally-clue-sync.yml/dispatches`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.GITHUB_DISPATCH_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'pllm-tally-webhook',
    },
    body: JSON.stringify({ ref: 'main' }),
  });
  if (!res.ok) return new Response('dispatch failed', { status: 502 });
  return new Response('ok', { status: 200 });
}
