// 구글 로그인입니다. 신청, 팀, 올린 대회가 누구 것인지 확인하는 데 씁니다.
// 이름과 이메일은 저장하지 않고, 구글이 준 계정 번호를 되돌릴 수 없게 바꾼 값만 저장합니다.
import { createHash, createHmac, createPublicKey, randomBytes, timingSafeEqual, verify } from 'node:crypto';

const CERTS = 'https://www.googleapis.com/oauth2/v3/certs';
const DAYS = 30;
let saved = { until: 0, keys: [] };
async function googleKeys(kid) {
  if (Date.now() > saved.until || !saved.keys.some((k) => k.kid === kid)) {
    const res = await fetch(CERTS, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`구글 열쇠 받기 실패: ${res.status}`);
    saved = { until: Date.now() + 3600_000, keys: (await res.json()).keys };
  }
  return saved.keys;
}

// 구글이 서명한 진짜 로그인 정보인지, 우리 사이트용이고 기한이 남았는지 확인합니다. 아니면 null입니다.
export async function verifyGoogle(token, clientId, getKeys = googleKeys, now = Date.now()) {
  const parts = typeof token === 'string' && token.length < 5000 ? token.split('.') : [];
  if (parts.length !== 3) return null;
  let head, body;
  try { [head, body] = parts.slice(0, 2).map((p) => JSON.parse(Buffer.from(p, 'base64url'))); } catch { return null; }
  if (head?.alg !== 'RS256' || !body) return null;
  if (body.aud !== clientId || !['https://accounts.google.com', 'accounts.google.com'].includes(body.iss)) return null;
  if (!(body.exp * 1000 > now) || typeof body.sub !== 'string' || !body.sub) return null;
  const jwk = (await getKeys(head.kid)).find((k) => k.kid === head.kid);
  if (!jwk) return null;
  const good = verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(parts[2], 'base64url'));
  return good ? body.sub : null;
}

// 로그인한 사람을 기억하는 쿠키입니다. 서명이 있어서 바꿔치기하면 바로 드러납니다.
export function sessions(secret) {
  const key = secret ? createHmac('sha256', secret).update('contest-hub session').digest() : randomBytes(32);
  const sign = (s) => createHmac('sha256', key).update(s).digest('base64url');
  return {
    make(sub, now = Date.now()) {
      const s = Buffer.from(JSON.stringify({ a: createHash('sha256').update(`google:${sub}`).digest('hex'), e: now + DAYS * 86_400_000 })).toString('base64url');
      return `${s}.${sign(s)}`;
    },
    read(value, now = Date.now()) {
      const [s, mac] = String(value ?? '').split('.');
      if (!s || !mac) return null;
      const [x, y] = [Buffer.from(mac), Buffer.from(sign(s))];
      if (x.length !== y.length || !timingSafeEqual(x, y)) return null;
      const { a, e } = JSON.parse(Buffer.from(s, 'base64url'));
      return e > now ? a : null;
    },
  };
}

export function accountRoutes({ app, store, h, Bad, codeLimit, clientId, secret, secure }) {
  const session = sessions(secret);
  const cookie = { httpOnly: true, sameSite: 'lax', secure, path: '/' };
  const current = (req) => (clientId ? session.read(req.get('cookie')?.match(/(?:^|;\s*)session=([^;]+)/)?.[1]) : null);
  app.get('/api/me', (req, res) => res.set('Cache-Control', 'no-store').json({ client_id: clientId || null, signed_in: Boolean(current(req)) }));
  app.post('/api/login', codeLimit, h(async (req, res) => {
    const sub = clientId ? await verifyGoogle(req.body?.credential, clientId) : null;
    if (!sub) throw new Bad('구글 로그인 실패. 다시 시도', 401);
    res.cookie('session', session.make(sub), { ...cookie, maxAge: DAYS * 86_400_000 }).status(204).end();
  }));
  app.post('/api/logout', (req, res) => res.clearCookie('session', cookie).status(204).end());
  // 신청과 팀은 번호로, 올린 대회는 contest:대회번호로 계정에 묶어 둡니다. 번호만 알아서는 열 수 없습니다.
  const need = (req) => { const who = current(req); if (!who) throw new Bad('구글 로그인 필요', 401); return who; };
  return {
    current, need,
    codes: async (req) => (await store.accountCodes(need(req))).reverse(),
    owns: async (req, code) => { const who = current(req); return Boolean(who) && (await store.accountCodes(who)).includes(code); },
    // 저장에 실패하면 나중에 열 방법이 없으므로, 신청이나 글을 저장하기 전에 먼저 부릅니다.
    async keep(req, code) {
      const who = need(req);
      try { await store.saveAccountCode(who, code); } catch (e) { console.error('계정에 저장 실패:', e.message); throw new Bad('저장 실패. 잠시 후 다시 시도', 502); }
    },
  };
}
