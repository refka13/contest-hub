import { api, backLink, el } from './common.js';
import { applicantTable } from './applicants.js';

const page = document.getElementById('page');
const id = new URLSearchParams(location.search).get('id') ?? '';

function login(c) {
  const msg = el('p', { class: 'error', role: 'alert' });
  const button = el('button', { class: 'primary' }, '들어가기');
  const form = el('form', { class: 'form' }, el('h1', {}, '담당자 확인'), el('p', { class: 'muted' }, c.title),
    el('label', {}, '담당자 비밀번호', el('input', { name: 'password', type: 'password', required: true, maxlength: 72, autocomplete: 'off' })),
    el('p', { class: 'muted' }, '대회를 추가할 때 정한 비밀번호. 잊었다면 관리자에게 문의'), msg, button);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    button.disabled = true; msg.textContent = '';
    try { await open(new FormData(form).get('password')); } catch (err) { msg.textContent = err.message; button.disabled = false; }
  });
  page.replaceChildren(backLink(), form);
}

// 비밀번호는 이 화면에만 두고 저장하지 않습니다. 화면을 닫으면 다시 적어야 합니다.
async function open(password) {
  const { contest, applications } = await api(`/contests/${id}/manage`, { method: 'POST', body: { password } });
  const msg = el('p', { class: 'error', role: 'alert' });
  const again = async () => { try { await open(password); } catch (e) { msg.textContent = e.message; } };
  page.replaceChildren(backLink(), el('section', { class: 'manage' }, ...applicantTable(contest, applications), msg,
    el('p', { class: 'muted' }, '마감되면 목록에서 사라지니 이 화면 주소를 저장해 두기. 받은 파일에는 학생 정보가 있어 공유 주의'),
    el('div', { class: 'actions' }, el('button', { type: 'button', onclick: again }, '새로 불러오기'),
      el('button', { type: 'button', onclick: () => login(contest) }, '나가기'))));
}

try {
  const { contest } = await api(`/contests/${encodeURIComponent(id)}`);
  if (contest.can_manage) login(contest);
  else page.replaceChildren(backLink(), el('p', { class: 'notice' }, '담당자 비밀번호가 없는 대회. 관리자에게 문의'));
} catch (e) {
  page.replaceChildren(el('h1', {}, e.message), el('p', {}, el('a', { href: '/' }, '대회 목록 보기')));
}
