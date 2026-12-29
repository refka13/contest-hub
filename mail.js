// 팀 신청이 오면 모집한 사람에게 메일을 보냅니다.
// 무료 서버는 메일을 직접 못 보내서, 구글 계정의 Apps Script(mail-script.gs)가 대신 보냅니다.
// 스크립트에는 한 번만 쓸 수 있는 번호만 알려 주고, 스크립트가 그 번호로 받는 주소를 다시 물어봅니다.
// 그래서 비밀 키가 필요 없고, 스크립트 주소가 알려져도 아무 데나 메일을 보낼 수 없습니다.
import { randomUUID } from 'node:crypto';

const DAILY = 10; // 모집 글 하나에 하루에 보내는 메일 수
export const EMAIL = /^[^\s@<>()[\],;:"'\\]+@[a-z0-9.-]+\.[a-z]{2,}$/i;

export function mailRoutes({ app, h, Bad, scriptUrl, day }) {
  const waiting = new Map();
  let sent = { day: '', posts: new Map() };
  app.get('/api/mail/:ticket', h(async (req, res) => {
    const mail = waiting.get(req.params.ticket);
    waiting.delete(req.params.ticket);
    if (!mail) throw new Bad('없는 주소', 404);
    res.set('Cache-Control', 'no-store').json(mail);
  }));
  // 메일이 안 가도 신청은 그대로 되도록 기다리지 않고, 오류는 기록만 합니다.
  return async function tell(post) {
    if (!scriptUrl || !post.email) return;
    if (sent.day !== day()) sent = { day: day(), posts: new Map() };
    const n = sent.posts.get(post.id) ?? 0;
    if (n >= DAILY) return;
    sent.posts.set(post.id, n + 1);
    const ticket = randomUUID();
    waiting.set(ticket, { to: post.email, topic: post.topic });
    try {
      const res = await fetch(scriptUrl, { method: 'POST', body: new URLSearchParams({ ticket }), signal: AbortSignal.timeout(60_000) });
      const answer = (await res.text()).slice(0, 100);
      if (answer !== 'ok') throw new Error(`HTTP ${res.status}`);
    } catch (e) { console.error('메일 보내기 실패:', e.message); } finally { waiting.delete(ticket); }
  };
}
