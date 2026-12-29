import { api, el } from './common.js';

// 구글 로그인 버튼입니다. 서버에 구글 클라이언트 ID가 없으면 아무것도 보여 주지 않습니다.
export const me = () => api('/me').catch(() => ({}));

let ready;
const google = () => ready ??= new Promise((done, fail) => {
  document.head.append(el('script', { src: 'https://accounts.google.com/gsi/client', async: true, onload: done, onerror: () => { ready = null; fail(new Error('구글 로그인 버튼 불러오기 실패')); } }));
});
export function loginBox(clientId, note, onDone) {
  const spot = el('div', { class: 'google' });
  const msg = el('p', { class: 'error', role: 'alert' });
  google().then(() => {
    window.google.accounts.id.initialize({ client_id: clientId, callback: async ({ credential }) => {
      msg.textContent = '';
      try { await api('/login', { method: 'POST', body: { credential } }); await onDone(); } catch (e) { msg.textContent = e.message; }
    } });
    window.google.accounts.id.renderButton(spot, { theme: 'outline', size: 'large', text: 'signin_with', locale: 'ko' });
  }).catch((e) => { msg.textContent = e.message; });
  return el('section', { class: 'login-box' }, el('p', {}, note), spot,
    el('p', { class: 'muted note' }, '구글 이름과 이메일은 저장 안 함. 카카오톡 안에서 안 열리면 크롬이나 사파리로 열기'), msg);
}

// 로그인한 사람에게만 다음 화면을 보여 줍니다. 로그인 전이면 spot 자리에 로그인 상자를 둡니다.
export async function afterLogin(spot, note, open) {
  const { client_id, signed_in } = await me();
  if (signed_in) return open();
  spot.replaceChildren(client_id ? loginBox(client_id, note, open) : el('p', { class: 'notice' }, '로그인 불러오기 실패. 새로고침 필요'));
}
