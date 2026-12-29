import { api, el, day } from './common.js';

const form = document.getElementById('lookup');
const result = document.getElementById('result');
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const code = new FormData(form).get('code').trim();
  try {
    const a = await api('/applications/lookup', { method: 'POST', body: { code } });
    result.replaceChildren(el('section', { class: 'done' }, el('h2', {}, a.title),
      el('p', {}, `${a.name} 이름으로 신청되어 있어요. 마감은 ${day(a.ends_on)}이에요.`),
      a.can_cancel ? el('button', { type: 'button', class: 'danger', onclick: () => cancel(code) }, '신청 취소하기')
        : el('p', {}, '마감된 뒤에는 취소할 수 없어요. 담당 선생님께 말씀해 주세요.')));
  } catch (err) { result.replaceChildren(el('p', { class: 'error' }, err.message)); }
});
async function cancel(code) {
  if (!confirm('신청을 취소할까요? 되돌릴 수 없어요.')) return;
  try {
    await api('/applications/cancel', { method: 'POST', body: { code } });
    form.reset();
    result.replaceChildren(el('p', { class: 'notice' }, '신청을 취소했어요.'));
  } catch (err) { result.replaceChildren(el('p', { class: 'error' }, err.message)); }
}
