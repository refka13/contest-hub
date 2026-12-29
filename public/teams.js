import { day, el } from './common.js';

// 팀원 모집 화면들이 함께 쓰는 조각입니다.
export const PACES = [['가볍게', '가볍게 (경험 삼아 끝까지 내기)'], ['꾸준히', '꾸준히 (정한 날은 꼭 모이기)'], ['빡세게', '빡세게 (상 타기 목표, 시간 많이 쓰기)']];
export const REQUEST_STATUS = { waiting: '확인 전', accepted: '팀원', member: '팀원, 아이디어 열림', rejected: '거절', removed: '팀에서 뺌', left: '팀에서 나감' };
export const GRADES = [1, 2, 3];
export const gradesText = (t) => (t.grades.length === 3 ? '전 학년' : `${t.grades.join('·')}학년만`);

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
  ['모집 학년', gradesText(t)], ['쓴 사람', `${t.grade}학년`], ['페이스', `${t.pace}, ${t.pace_note}`],
  ['입장 퀘스트', t.quest], ['미리 해둔 것', t.owner_done],
  ['인원', `${t.size}명 구함, ${t.joined}명 참가`], ['모집 마감', `${day(t.until)}까지`]]);

// 모집 글 카드. 대회 페이지와 첫 화면에서 씁니다.
export const teamCard = (t, title) => el('li', {}, el('a', { href: `/join?id=${t.id}` },
  el('span', { class: 'when' }, el('strong', { class: t.state !== '모집 중' && 'off' }, t.state === '모집 중' ? `${t.size - t.joined}명 구함` : t.state), el('small', {}, `${day(t.until)}까지`)),
  el('span', { class: 'labels' }, el('span', { class: 'subject' }, gradesText(t)), el('span', { class: 'subject' }, t.pace)),
  el('span', { class: 'name' }, t.topic),
  title && el('small', { class: 'host' }, title),
  el('small', { class: 'host' }, t.pace_note),
  el('small', { class: 'seen' }, `${t.grade}학년이 모집, ${t.interested}명 관심`)));

export const codeBox = (title, code, ...notes) => {
  const box = el('section', { class: 'done', tabindex: -1 }, el('h2', {}, title),
    el('p', {}, '팀 번호 꼭 적어 두기. 다시 보기 불가'), el('p', { class: 'code' }, code), ...notes.map((n) => el('p', {}, n)),
    el('p', {}, el('a', { href: '/team' }, '내 팀 보기')));
  return box;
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
