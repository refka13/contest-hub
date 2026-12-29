import { api, backLink, el, visitor } from './common.js';
import { GOALS, GRADES, ROLES, area, choices, codeBox, field, sendForm, teamFacts, who } from './teams.js';

const page = document.getElementById('page');
const id = new URLSearchParams(location.search).get('id') ?? '';

// 누른 글을 이 브라우저에 기억해 두고, 다시 누르면 취소합니다.
function interestButton(t) {
  const key = `interest-${t.id}`;
  let on = false;
  try { on = localStorage.getItem(key) === '1'; } catch { /* 저장이 막힌 브라우저 */ }
  const count = el('p', { role: 'status' });
  const button = el('button', { type: 'button' });
  const draw = (n) => {
    count.textContent = n ? `현재 ${n}명이 관심 중` : '아직 관심 없음. 첫 번째로 누르기';
    button.textContent = on ? '관심 취소' : '관심 있음'; button.setAttribute('aria-pressed', on);
  };
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      const { interested } = await api(`/teams/${t.id}/interest`, { method: 'POST', body: { visitor: visitor(), on: !on } });
      on = !on; draw(interested);
      try { if (on) localStorage.setItem(key, '1'); else localStorage.removeItem(key); } catch { /* 저장이 막힌 브라우저 */ }
    } catch (e) { count.textContent = e.message; }
    button.disabled = false;
  });
  draw(t.interested);
  return [count, button];
}

function render(t, contest) {
  document.title = `${t.topic} | 팀원 모집`;
  const head = [backLink(), el('section', { class: 'form-card form-head' }, el('h1', {}, t.topic),
    el('p', {}, el('a', { href: `/contest?id=${contest.id}` }, contest.title))), teamFacts(t),
  el('section', { class: 'form-card form-notice' }, el('h2', {}, '모집 공지'), el('p', { class: 'pre' }, t.notice))];
  if (t.state !== '모집 중') { page.replaceChildren(...head, el('p', { class: 'notice' }, t.state)); return; }
  const form = sendForm('신청하기', [
    el('div', { class: 'form-part' }, el('h2', {}, '같이 할래요'), el('p', { class: 'muted' }, '모집한 사람에게 학년과 답변만 먼저 보임. 이름과 학번은 받아준 뒤에 보임. 받아주면 3일 가합류부터 시작')),
    choices('내 학년', 'grade', GRADES.filter((n) => t.grades.includes(n)).map((n) => [n, `${n}학년`])),
    choices('내가 맡을 일', 'role', ROLES),
    choices('어디까지 하고 싶은지', 'goal', GOALS, { note: `모집한 사람의 목표: ${t.goal}` }),
    field(t.question, area('answer', 3, 1000, '거창하지 않아도 됨. 떠오르는 생각 한두 문장이면 충분'), '20자 이상'),
    field('가합류 3일 동안 해올 것 하나', el('input', { name: 'promise', required: true, maxlength: 200, placeholder: '거창하지 않아도 됨 (예: 급식실 사진 3장 찍어오기)' }), '작은 일이면 충분. 3일 안에 해오면 정식 팀원, 안 해오면 자동으로 빠짐'),
    ...who(),
    el('label', { class: 'check' }, el('input', { type: 'checkbox', name: 'notice_ok', required: true }), '모집 공지 확인함'),
    el('label', { class: 'check' }, el('input', { type: 'checkbox', name: 'agree', required: true }), '팀 구성을 위해 관리자가 학번, 이름, 답변을 보고, 받아준 뒤 모집한 사람이 학번과 이름을, 팀원이 이름을 보는 것에 동의 (동의하지 않으면 신청 불가)'),
  ], async (f) => {
    const body = { ...Object.fromEntries(f), grade: Number(f.get('grade')), notice_ok: f.has('notice_ok'), agree: f.has('agree') };
    const { code } = await api(`/teams/${id}/join`, { method: 'POST', body });
    return codeBox('신청 완료', code, '알림은 안 가니 내 팀 보기에서 결과 확인');
  });
  const [count, like] = interestButton(t);
  const write = el('button', { type: 'button', class: 'primary', onclick: () => { form.hidden = false; write.hidden = true; form.scrollIntoView({ behavior: 'smooth' }); form.querySelector('input').focus({ preventScroll: true }); } }, '신청서 쓰기');
  form.hidden = true;
  page.replaceChildren(...head, el('section', { class: 'interest' }, count, el('div', { class: 'actions' }, like, write),
    el('p', { class: 'muted note' }, '관심은 이름 없이 숫자만 보임. 신청서는 4가지만 쓰면 끝')), form);
}

try {
  const { team, contest } = await api(`/teams/${encodeURIComponent(id)}`);
  render(team, contest);
} catch (e) { page.replaceChildren(backLink(), el('h1', {}, e.message)); }
