import { api, backLink, el } from './common.js';
import { afterLogin } from './account.js';
import { contestFields, contestValues } from './fields.js';

const form = document.getElementById('add');
document.querySelector('main').prepend(backLink());
const msg = el('p', { class: 'error', role: 'alert' });
const button = el('button', { class: 'primary' }, '추가하기');
const spot = el('div', {});
form.replaceWith(spot);
form.append(...contestFields(), msg, button);
afterLogin(spot, '구글로 로그인하면 대회 추가 가능. 신청자와 결과는 같은 계정으로 관리', () => spot.replaceWith(form));

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  button.disabled = true; msg.textContent = '';
  try {
    const body = await contestValues(form);
    await api('/contests', { method: 'POST', body });
    const done = el('section', { class: 'done', tabindex: -1 }, el('h2', {}, '추가 완료'),
      el('p', {}, `"${body.title}" 대회는 관리자 확인 후 목록에 공개`),
      el('p', {}, '신청자 보기와 결과 쓰기는 내 신청 페이지의 내가 올린 대회에서'), el('p', {}, el('a', { href: '/my' }, '내가 올린 대회 보기')),
      el('p', {}, el('a', { href: '/add' }, '다른 대회 추가하기')));
    form.replaceWith(done); done.focus();
  } catch (err) { msg.textContent = err.message; button.disabled = false; }
});
