import { api, backLink, el, day } from './common.js';

document.querySelector('main').prepend(backLink());
const form = document.getElementById('lookup');
const result = document.getElementById('result');
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const code = new FormData(form).get('code').trim();
  try {
    const a = await api('/applications/lookup', { method: 'POST', body: { code } });
    result.replaceChildren(el('section', { class: 'done' }, el('h2', {}, a.title),
      el('p', {}, `신청자: ${a.name}, 마감: ${day(a.ends_on)}`),
      a.can_cancel ? el('button', { type: 'button', class: 'danger', onclick: () => cancel(code) }, '신청 취소하기')
        : el('p', {}, '마감 후 취소 불가. 담당 선생님께 문의')));
  } catch (err) { result.replaceChildren(el('p', { class: 'error' }, err.message)); }
});
async function cancel(code) {
  if (!confirm('신청 취소? 복구 불가')) return;
  try {
    await api('/applications/cancel', { method: 'POST', body: { code } });
    form.reset();
    result.replaceChildren(el('p', { class: 'notice' }, '신청 취소 완료'));
  } catch (err) { result.replaceChildren(el('p', { class: 'error' }, err.message)); }
}
