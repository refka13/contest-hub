import { el } from './common.js';

// 결과를 쓰는 칸입니다. 담당자 화면과 관리자 화면이 함께 씁니다.
export function resultForm(c, save) {
  const input = (name, placeholder) => { const t = el('textarea', { name, rows: 5, maxlength: 2000, placeholder }); t.value = c[name] ?? ''; return t; };
  const msg = el('p', { role: 'status' });
  const form = el('form', { class: 'form' }, el('h2', {}, '결과'),
    el('p', { class: 'muted' }, '누구나 볼 수 있음. 학번과 전화번호는 쓰지 않기'),
    el('label', {}, '수상 내역 (한 줄에 상 하나)', input('winners', '최우수상: 김하나 (2학년)\n우수상: 이두리 (1학년), 박세찬 (2학년)')),
    el('label', {}, '선정된 사람 (한 줄에 한 명 또는 한 팀)', input('selected', '김하나 (2학년)\n이두리 (1학년)')),
    el('label', { class: 'check' }, el('input', { type: 'checkbox', name: 'agree', required: true }), '이름이 공개되는 것을 본인에게 확인함'),
    msg, el('button', { class: 'primary' }, '결과 저장하기'));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    try { await save({ winners: f.get('winners'), selected: f.get('selected'), agree: f.has('agree') }); msg.className = ''; msg.textContent = '저장 완료'; } catch (err) { msg.className = 'error'; msg.textContent = err.message; }
  });
  return form;
}
