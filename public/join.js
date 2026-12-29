import { api, backLink, el, visitor } from './common.js';
import { afterLogin } from './account.js';
import { GRADES, area, choices, doneBox, field, linked, sendForm, teamFacts, who } from './teams.js';

const page = document.getElementById('page');
const id = new URLSearchParams(location.search).get('id') ?? '';

function render(t, contest) {
  document.title = `${t.topic} | 팀원 모집`;
  const head = [backLink(), el('section', { class: 'form-card form-head' }, el('h1', {}, t.topic),
    el('p', {}, el('a', { href: `/contest?id=${contest.id}` }, contest.title))), teamFacts(t),
  el('section', { class: 'form-card form-notice' }, el('h2', {}, '모집 공지'), el('p', { class: 'pre' }, linked(t.notice)))];
  const seen = el('p', { class: 'muted' }, `${t.viewers}명 조회`);
  if (t.state !== '모집 중') { page.replaceChildren(...head, el('p', { class: 'notice' }, t.state), seen); return; }
  const form = sendForm('신청하기', [
    el('div', { class: 'form-part' }, el('h2', {}, '같이 할래요'), el('p', { class: 'muted' }, '모집한 사람에게 학년, 퀘스트, 한마디만 먼저 보임. 이름과 학번은 받아준 뒤에 보임')),
    choices('내 학년', 'grade', GRADES.filter((n) => t.grades.includes(n)).map((n) => [n, `${n}학년`])),
    field(`입장 퀘스트: ${t.quest}`, area('answer', 4, 1000, '거창하지 않아도 됨. 링크와 한 줄이면 충분'), '10자 이상'),
    field('하고 싶은 한마디', el('input', { name: 'comment', maxlength: 200, autocomplete: 'off', placeholder: '발표는 자신 있음' }), '안 써도 됨. 받기 전에도 보이니 이름과 학번은 쓰지 않기', false),
    ...who(),
    el('label', { class: 'check' }, el('input', { type: 'checkbox', name: 'notice_ok', required: true }), '모집 공지 확인함'),
    el('label', { class: 'check' }, el('input', { type: 'checkbox', name: 'agree', required: true }), '팀 구성을 위해 관리자가 학번, 이름, 퀘스트, 한마디를 보고, 받아준 뒤 모집한 사람이 학번과 이름을, 팀원이 이름을 보는 것에 동의 (동의하지 않으면 신청 불가)'),
  ], async (f) => {
    const body = { ...Object.fromEntries(f), grade: Number(f.get('grade')), notice_ok: f.has('notice_ok'), agree: f.has('agree') };
    await api(`/teams/${id}/join`, { method: 'POST', body });
    return doneBox('신청 완료', '알림은 안 가니 내 팀 보기에서 결과 확인');
  });
  const write = el('button', { type: 'button', class: 'primary', onclick: () => { write.hidden = true; afterLogin(spot, '구글로 로그인하면 신청 가능. 결과는 같은 계정으로 확인', () => { spot.replaceChildren(form); form.scrollIntoView({ behavior: 'smooth' }); form.querySelector('input').focus({ preventScroll: true }); }); } }, '신청서 쓰기');
  const spot = el('div', {});
  page.replaceChildren(...head, write, spot, seen);
}

try {
  // 조회수를 못 세도 글은 그대로 보입니다.
  await api(`/teams/${encodeURIComponent(id)}/visit`, { method: 'POST', body: { visitor: visitor() } }).catch(() => {});
  const { team, contest } = await api(`/teams/${encodeURIComponent(id)}`);
  render(team, contest);
} catch (e) { page.replaceChildren(backLink(), el('h1', {}, e.message)); }
