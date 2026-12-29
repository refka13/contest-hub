import { api, day, el } from './common.js';
import { loginBox, me } from './account.js';

// 팀원 모집 화면들이 함께 쓰는 조각입니다.
export const REQUEST_STATUS = { waiting: '확인 전', accepted: '팀원', member: '팀원, 아이디어 열림', rejected: '거절', removed: '팀에서 뺌', left: '팀에서 나감' };
export const GRADES = [1, 2, 3];
export const gradesText = (t) => (t.grades.length === 3 ? '전 학년' : `${t.grades.join('·')}학년만`);

// 모집한 사람까지 합친 팀 인원 중 몇 명을 더 찾는지 씁니다.
export const seats = (t) => (t.joined >= t.size ? `${t.size + 1}명 다 모임` : `${t.size + 1}명 중 ${t.size - t.joined}명 찾는 중`);

export const must = () => el('span', { class: 'must' }, ' 필수');
export const field = (label, input, note, required = true) => el('label', { class: 'form-card' },
  el('span', {}, label, required && must()), note && el('span', { class: 'muted note' }, note), input);
// 하나 고르기(radio)와 여러 개 고르기(checkbox). options는 값 또는 [값, 보이는 글]입니다.
export const choices = (label, name, options, { type = 'radio', note } = {}) => el('fieldset', { class: 'form-card' },
  el('legend', {}, label, must()), note && el('p', { class: 'muted note' }, note),
  el('div', { class: 'part-list' }, ...options.map((o) => [o].flat()).map(([value, text = value]) => el('label', { class: 'part' },
    el('input', { type, name, value, required: type === 'radio' }), text))));
export const area = (name, rows, maxlength, placeholder, props = {}) => el('textarea', { name, rows, maxlength, placeholder, required: true, ...props });
export const who = () => [
  field('학번', el('input', { name: 'student_no', required: true, inputmode: 'numeric', pattern: '[0-9]{4,10}', title: '숫자 4~10자리', placeholder: '20315', autocomplete: 'off' })),
  field('이름', el('input', { name: 'name', required: true, maxlength: 20, autocomplete: 'name' })),
];

export const facts = (rows) => el('dl', {}, ...rows.filter(([, v]) => v).flatMap(([k, v]) => [el('dt', {}, k), el('dd', { class: 'pre' }, v)]));
export const teamFacts = (t) => facts([
  ['모집 학년', gradesText(t)], ['쓴 사람', `${t.grade}학년`], ['입장 퀘스트', t.quest], ['미리 해둔 것', t.owner_done],
  ['인원', `${seats(t)} (모집한 사람 포함)`], ['모집 마감', `${day(t.until)}까지`]]);

// 모집 글 카드. 대회 페이지와 첫 화면에서 씁니다.
export const teamCard = (t, title) => el('li', {}, el('a', { href: `/join?id=${t.id}` },
  el('span', { class: 'when' }, el('strong', { class: t.state !== '모집 중' && 'off' }, t.state === '모집 중' ? seats(t) : t.state), el('small', {}, `${day(t.until)}까지`)),
  el('span', { class: 'labels' }, el('span', { class: 'subject' }, gradesText(t))),
  el('span', { class: 'name' }, t.topic),
  title && el('small', { class: 'host' }, title),
  el('small', { class: 'seen' }, `${t.grade}학년이 모집, ${t.viewers}명 조회`)));

// 주소를 눌러 볼 수 있게 합니다.
export const linked = (text) => el('span', {}, ...text.split(/(https?:\/\/[^\s<>"']+)/).map((s, i) => (i % 2 ? el('a', { href: s, target: '_blank', rel: 'noopener noreferrer nofollow' }, s) : s)));

export const copyButton = (code) => {
  const button = el('button', { type: 'button', onclick: async () => {
    try { await navigator.clipboard.writeText(code); button.textContent = '복사 완료'; } catch { button.textContent = '복사 실패. 직접 적어 두기'; }
  } }, '번호 복사');
  return button;
};
export const codeBox = (title, { code, saved }, ...notes) => {
  const SAVED = '구글 계정에 저장 완료. 내 팀 보기에서 바로 열기 가능';
  const keep = el('p', {}, saved ? SAVED : '팀 번호 꼭 적어 두기. 다시 보기 불가');
  const login = el('div', {});
  if (!saved) me().then(({ client_id, signed_in }) => {
    if (!client_id || signed_in) return;
    login.append(loginBox(client_id, '구글로 로그인하면 이 번호 자동 저장', async () => {
      await api('/me/teams', { method: 'POST', body: { code } });
      keep.textContent = SAVED; login.replaceChildren();
    }));
  });
  return el('section', { class: 'done', tabindex: -1 }, el('h2', {}, title), keep,
    el('p', { class: 'code' }, code), copyButton(code), ...notes.map((n) => el('p', {}, n)), login,
    el('p', {}, el('a', { href: '/team' }, '내 팀 보기')));
};
// 제출 버튼과 오류 문구를 붙인 폼입니다.
export function sendForm(label, children, send) {
  const msg = el('p', { class: 'error', role: 'alert' });
  const button = el('button', { class: 'primary' }, label);
  const form = el('form', { class: 'form answer-form' }, ...children, msg, button);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    button.disabled = true; msg.textContent = '';
    try { const done = await send(new FormData(form)); form.replaceWith(done); done.focus(); } catch (err) { msg.textContent = err.message; button.disabled = false; }
  });
  return form;
}
