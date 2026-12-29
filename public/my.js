import { api, backLink, day, el } from './common.js';
import { afterLogin } from './account.js';

document.querySelector('main').prepend(backLink());
const box = document.getElementById('mine');
const STATUS = { pending: '관리자 확인 중', published: '공개 중', hidden: '숨김' };
const msg = el('p', { class: 'error', role: 'alert' });

async function show() {
  try {
    const { applications, contests } = await api('/me/activity');
    msg.textContent = '';
    box.replaceChildren(...[msg,
      applications.length ? el('ul', { class: 'my-list' }, ...applications.map((a) => el('li', {},
        el('div', {}, a.open ? el('a', { href: `/contest?id=${a.contest_id}` }, a.title) : a.title, el('small', {}, `신청자 ${a.name}, ${a.can_cancel ? `${day(a.ends_on)}까지 취소 가능` : '마감'}`)),
        a.can_cancel && el('button', { type: 'button', class: 'danger', onclick: () => cancel(a) }, '신청 취소'))))
        : el('p', { class: 'muted' }, '신청한 대회 없음'),
      contests.length > 0 && el('h2', {}, '내가 올린 대회'),
      contests.length > 0 && el('ul', { class: 'my-list' }, ...contests.map((c) => el('li', {},
        el('div', {}, el('a', { href: `/manage?id=${c.id}` }, c.title), el('small', {}, `${STATUS[c.status]}, 신청 ${c.applicants}건`)),
        el('a', { class: 'button', href: `/manage?id=${c.id}` }, '신청자와 결과')))),
      el('p', {}, el('a', { href: '/team' }, '내 팀 보기'))].filter(Boolean));
  } catch (e) { box.replaceChildren(el('p', { class: 'error' }, e.message)); }
}
async function cancel(a) {
  if (!confirm(`"${a.title}" 신청 취소? 복구 불가`)) return;
  try { await api('/applications/cancel', { method: 'POST', body: { code: a.code } }); await show(); } catch (e) { msg.textContent = e.message; }
}
afterLogin(box, '구글로 로그인하면 내 신청이 나옴', show);
