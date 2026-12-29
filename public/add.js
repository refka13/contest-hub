import { api, backLink, el } from './common.js';
import { contestFields, contestValues } from './fields.js';

const form = document.getElementById('add');
document.querySelector('main').prepend(backLink());
const msg = el('p', { class: 'error', role: 'alert' });
const button = el('button', { class: 'primary' }, '추가하기');
form.append(...contestFields(), msg, button);

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  button.disabled = true; msg.textContent = '';
  try {
    const body = await contestValues(form);
    await api('/contests', { method: 'POST', body });
    const done = el('section', { class: 'done', tabindex: -1 }, el('h2', {}, '추가 완료'),
      el('p', {}, `"${body.title}" 대회는 관리자 확인 후 목록에 공개`),
      body.manage_password && el('p', {}, '담당자 비밀번호 꼭 적어 두기. 신청자를 확인할 때 필요'),
      el('p', {}, el('a', { href: '/add' }, '다른 대회 추가하기')));
    form.replaceWith(done); done.focus();
  } catch (err) { msg.textContent = err.message; button.disabled = false; }
});
