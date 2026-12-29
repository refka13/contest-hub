import { el } from './common.js';

// 신청서 질문입니다. 만드는 칸(추가하기, 관리자)과 답하는 칸(신청서)이 함께 씁니다.
const TYPES = [['short', '단답'], ['long', '장문'], ['choice', '하나 고르기'], ['multi', '여러 개 고르기']];
const MAX = 20;
const button = (label, onclick, props = {}) => el('button', { type: 'button', onclick, ...props }, label);
const newId = () => [...crypto.getRandomValues(new Uint8Array(5))].map((x) => x.toString(16).padStart(2, '0')).join('');

function optionRow(value = '') {
  const input = el('input', { maxlength: 100, required: true, placeholder: '선택지', 'aria-label': '선택지' });
  input.value = value;
  const row = el('li', {}, input, button('삭제', () => row.remove()));
  return row;
}

function questionCard(q, onchange) {
  const title = el('input', { maxlength: 200, required: true, placeholder: '예: 참가하고 싶은 이유', 'aria-label': '질문' });
  title.value = q.label;
  const type = el('select', { 'aria-label': '답변 방식' }, ...TYPES.map(([v, l]) => el('option', { value: v }, l)));
  type.value = q.type;
  const list = el('ol', {}, ...q.options.map(optionRow));
  const more = button('선택지 추가', () => { const row = optionRow(); list.append(row); row.firstChild.focus(); });
  const options = el('div', { class: 'options' }, list, more);
  const required = el('input', { type: 'checkbox', checked: q.required });
  // 숨긴 선택지는 화면에서 없애야 빈 칸 때문에 제출이 막히지 않습니다.
  const sync = () => {
    const picking = ['choice', 'multi'].includes(type.value);
    if (picking && !list.children.length) list.append(optionRow(), optionRow());
    if (picking) card.insertBefore(options, foot); else options.remove();
  };
  const move = (by) => {
    const other = by < 0 ? card.previousElementSibling : card.nextElementSibling;
    if (other) { if (by < 0) other.before(card); else other.after(card); onchange(); }
  };
  const foot = el('div', { class: 'question-foot' },
    el('label', { class: 'check' }, required, '필수 답변'),
    button('위로', () => move(-1)), button('아래로', () => move(1)),
    button('질문 삭제', () => { card.remove(); onchange(); }, { class: 'danger' }));
  const card = el('li', { class: 'question' }, el('div', { class: 'question-head' }, title, type), foot);
  type.addEventListener('change', sync);
  sync();
  card.read = () => ({
    id: q.id, type: type.value, label: title.value, required: required.checked,
    options: options.isConnected ? [...list.querySelectorAll('input')].map((i) => i.value) : [],
  });
  return card;
}

export function questionEditor(questions = []) {
  const list = el('ul', { class: 'questions' });
  const add = button('질문 추가', () => {
    const card = questionCard({ id: newId(), type: 'short', label: '', required: true, options: [] }, sync);
    list.append(card); sync(); card.querySelector('input').focus();
  });
  const sync = () => { add.disabled = list.children.length >= MAX; };
  list.append(...questions.map((q) => questionCard(q, sync)));
  sync();
  const box = el('fieldset', { class: 'question-editor' }, el('legend', {}, '신청서 질문'),
    el('p', { class: 'muted' }, `학번과 이름은 자동 포함. 더 물어볼 내용만 추가 (${MAX}개까지). 주민등록번호, 비밀번호 질문은 금지`), list, add);
  box.read = () => [...list.children].map((card) => card.read());
  return box;
}

// ===== 신청서 =====
export function answerFields(questions) {
  return questions.map((q) => {
    const name = `q:${q.id}`;
    const title = [q.label, q.required && el('span', { class: 'must' }, ' 필수')];
    if (q.type === 'choice' || q.type === 'multi') {
      return el('fieldset', { class: 'form-card' }, el('legend', {}, ...title.filter(Boolean)),
        ...q.options.map((o) => el('label', { class: 'check' },
          el('input', { type: q.type === 'choice' ? 'radio' : 'checkbox', name, value: o, required: q.type === 'choice' && q.required }), o)));
    }
    return el('label', { class: 'form-card' }, el('span', {}, ...title.filter(Boolean)),
      el(q.type === 'long' ? 'textarea' : 'input', { name, required: q.required, maxlength: q.type === 'long' ? 1000 : 200, ...(q.type === 'long' && { rows: 4 }) }));
  });
}
export const readAnswers = (questions, data) => Object.fromEntries(questions.map((q) => [q.id,
  q.type === 'multi' ? data.getAll(`q:${q.id}`) : data.get(`q:${q.id}`) ?? '']));
