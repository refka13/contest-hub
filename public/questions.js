import { el } from './common.js';

// 신청서 질문입니다. 만드는 칸(추가하기, 관리자)과 답하는 칸(신청서)이 함께 씁니다.
const TYPES = [['short', '단답'], ['long', '장문'], ['choice', '하나 고르기'], ['multi', '여러 개 고르기'], ['notice', '공지사항']];
const MAX = 20;
const button = (label, onclick, props = {}) => el('button', { type: 'button', onclick, ...props }, label);
const newId = () => [...crypto.getRandomValues(new Uint8Array(5))].map((x) => x.toString(16).padStart(2, '0')).join('');

function optionRow(value = '', name = '선택지', placeholder = name, onremove = () => {}) {
  const input = el('input', { maxlength: 100, required: true, placeholder, 'aria-label': name });
  input.value = value;
  const row = el('li', {}, input, button('삭제', () => { row.remove(); onremove(); }));
  return row;
}

function questionCard(q, onchange, parts) {
  const title = el('input', { maxlength: 200, required: true, placeholder: '예: 참가하고 싶은 이유', 'aria-label': '질문' });
  title.value = q.label;
  // 공지사항은 답을 받지 않으므로 질문 칸 대신 긴 글 칸을 씁니다.
  const notice = el('textarea', { maxlength: 1000, required: true, rows: 4, placeholder: '예: 준비물은 각자 가져오기', 'aria-label': '공지사항 내용' });
  notice.value = q.label;
  const type = el('select', { 'aria-label': '답변 방식' }, ...TYPES.map(([v, l]) => el('option', { value: v }, l)));
  type.value = q.type;
  const list = el('ol', {}, ...q.options.map((o) => optionRow(o)));
  const more = button('선택지 추가', () => { const row = optionRow(); list.append(row); row.firstChild.focus(); });
  const options = el('div', { class: 'options' }, list, more);
  const required = el('input', { type: 'checkbox', checked: q.required });
  // 숨긴 선택지는 화면에서 없애야 빈 칸 때문에 제출이 막히지 않습니다.
  const sync = () => {
    const reading = type.value === 'notice';
    const [from, to] = reading ? [title, notice] : [notice, title];
    if (head.contains(from)) { to.value = from.value; from.replaceWith(to); }
    must.hidden = reading;
    const picking = ['choice', 'multi'].includes(type.value);
    if (picking && !list.children.length) list.append(optionRow(), optionRow());
    if (picking) card.insertBefore(options, foot); else options.remove();
  };
  const move = (by) => {
    const other = by < 0 ? card.previousElementSibling : card.nextElementSibling;
    if (other) { if (by < 0) other.before(card); else other.after(card); onchange(); }
  };
  // 어느 부문에 물을지 고르는 칸입니다. 부문 이름 대신 부문 칸(row)을 기억해서 이름을 바꿔도 이어집니다.
  let part = parts().find((row) => q.part && row.firstChild.value === q.part) ?? null;
  const who = el('select', { 'aria-label': '보여줄 부문' });
  const whoLabel = el('label', { class: 'who' }, '보여줄 부문', who);
  who.addEventListener('change', () => { part = parts()[who.value] ?? null; });
  const must = el('label', { class: 'check' }, required, '필수 답변');
  const foot = el('div', { class: 'question-foot' }, must,
    button('위로', () => move(-1)), button('아래로', () => move(1)),
    button('삭제', () => { card.remove(); onchange(); }, { class: 'danger' }));
  const head = el('div', { class: 'question-head' }, q.type === 'notice' ? notice : title, type);
  const card = el('li', { class: 'question' }, head, whoLabel, foot);
  type.addEventListener('change', sync);
  sync();
  card.pickedPart = () => part;
  card.syncParts = () => {
    const rows = parts();
    if (!rows.includes(part)) part = null;
    who.replaceChildren(el('option', { value: '' }, '모든 부문'), ...rows.map((row, i) => el('option', { value: i }, row.firstChild.value.trim() || `부문 ${i + 1}`)));
    who.value = part ? rows.indexOf(part) : '';
    whoLabel.hidden = !rows.length;
  };
  card.syncParts();
  card.read = () => ({
    id: q.id, type: type.value, label: type.value === 'notice' ? notice.value : title.value, required: type.value !== 'notice' && required.checked, part: part ? part.firstChild.value.trim() : '',
    options: options.isConnected ? [...list.querySelectorAll('input')].map((i) => i.value) : [],
  });
  return card;
}

export function questionEditor(all = []) {
  const saved = all.find((q) => q.type === 'part');
  const partId = saved?.id ?? newId();
  const partList = el('ol', {});
  const parts = () => [...partList.children];
  const list = el('ul', { class: 'questions' });
  const cards = () => [...list.children];
  const syncParts = () => cards().forEach((card) => card.syncParts());
  const examples = ['예: 하드웨어', '예: 소프트웨어'];
  const partRow = (value) => optionRow(value, '부문 이름', examples[parts().length] ?? '부문 이름', () => {
    if (parts().length === 1) partList.replaceChildren(); // 부문이 하나만 남으면 나눌 필요가 없습니다.
    syncParts();
  });
  const addPart = button('부문 추가', () => {
    const first = !parts().length;
    const row = partRow('');
    partList.append(row);
    if (first) partList.append(partRow(''));
    syncParts(); row.firstChild.focus();
  });
  partList.addEventListener('input', syncParts);
  for (const o of saved?.options ?? []) partList.append(partRow(o));

  const add = button('질문 추가', () => {
    // 같은 부문 질문을 이어서 쓰기 쉽게, 바로 앞 질문의 부문을 따라갑니다.
    const part = cards().at(-1)?.pickedPart()?.firstChild.value ?? '';
    const card = questionCard({ id: newId(), type: 'short', label: '', required: true, options: [], part }, sync, parts);
    list.append(card); sync(); card.querySelector('input').focus();
  });
  const sync = () => { add.disabled = list.children.length >= MAX; };
  list.append(...all.filter((q) => q !== saved).map((q) => questionCard(q, sync, parts)));
  sync();
  const box = el('fieldset', { class: 'question-editor' }, el('legend', {}, '신청서 질문'),
    el('div', { class: 'options' }, el('strong', {}, '부문 나누기'),
      el('p', { class: 'muted' }, '한 대회가 여러 부문이면 추가. 신청할 때 부문을 고르면 그 부문 질문 표시'), partList, addPart),
    el('strong', {}, '질문과 공지사항'),
    el('p', { class: 'muted' }, `학번과 이름은 자동 포함. 더 물어볼 내용만 추가 (${MAX}개까지). 공지사항은 글만 표시`), list, add);
  box.read = () => [
    ...(parts().length ? [{ id: partId, type: 'part', label: '부문', required: true, options: parts().map((row) => row.firstChild.value) }] : []),
    ...cards().map((card) => card.read())];
  return box;
}

// ===== 신청서 =====
export const partOf = (questions) => questions.find((q) => q.type === 'part');
export function partField(q, onpick) {
  return el('fieldset', { class: 'form-card parts' }, el('legend', {}, '부문 선택', el('span', { class: 'must' }, ' 필수')),
    el('div', { class: 'part-list' }, ...q.options.map((o) => el('label', { class: 'part' },
      el('input', { type: 'radio', name: `q:${q.id}`, value: o, required: true, onchange: () => onpick(o) }), o))));
}
// 고른 부문의 질문만 보이고, 숨긴 질문은 빈칸이어도 제출을 막지 않게 꺼 둡니다.
export function showPart(questions, fields, part) {
  questions.forEach((q, i) => {
    const off = Boolean(q.part) && q.part !== part;
    fields[i].hidden = off;
    for (const input of fields[i].querySelectorAll('input, textarea')) input.disabled = off;
  });
}
export function answerFields(questions) {
  return questions.map((q) => {
    if (q.type === 'notice') return el('section', { class: 'form-card form-notice' }, el('h2', {}, '공지사항'), el('p', { class: 'pre' }, q.label));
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
export const readAnswers = (questions, data) => Object.fromEntries(questions.filter((q) => q.type !== 'notice').map((q) => [q.id,
  q.type === 'multi' ? data.getAll(`q:${q.id}`) : data.get(`q:${q.id}`) ?? '']));
