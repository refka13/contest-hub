import { api, backLink, el } from './common.js';
import { afterLogin } from './account.js';
import { applicantTable } from './applicants.js';
import { resultForm } from './resultform.js';

// 대회를 올린 구글 계정으로 로그인해야 열립니다.
const page = document.getElementById('page');
const id = new URLSearchParams(location.search).get('id') ?? '';
const spot = el('div', {});

async function open() {
  try {
    const { contest, applications } = await api(`/contests/${encodeURIComponent(id)}/manage`);
    spot.replaceChildren(el('section', { class: 'manage' }, ...applicantTable(contest, applications),
      el('p', { class: 'muted' }, '받은 파일에는 학생 정보가 있어 공유 주의'),
      el('div', { class: 'actions' }, el('button', { type: 'button', onclick: open }, '새로 불러오기'))),
    resultForm(contest, (body) => api(`/contests/${contest.id}/results`, { method: 'PUT', body })));
  } catch (e) { spot.replaceChildren(el('p', { class: 'notice' }, e.message)); }
}
page.replaceChildren(backLink(), el('h1', {}, '대회 관리'), spot);
afterLogin(spot, '대회를 올린 구글 계정으로 로그인', open);
