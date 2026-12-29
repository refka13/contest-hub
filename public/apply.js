import { api, applyBlock, backLink, day, dday, el, hostName } from './common.js';
import { answerFields, readAnswers } from './questions.js';

const page = document.getElementById('page');
const id = new URLSearchParams(location.search).get('id') ?? '';

function render(c, today) {
  document.title = `${c.title} 신청서 | 대회 게시판`;
  const head = el('section', { class: 'form-card form-head' }, el('h1', {}, c.title),
    el('p', {}, [c.host && hostName(c), `${day(c.ends_on)}까지`, dday(c, today)].filter(Boolean).join(', ')),
    c.submit_items && el('p', { class: 'pre' }, `제출할 것: ${c.submit_items}`));
  const block = c.kind === 'school' ? applyBlock(c, today) : '교외대회는 공식 페이지에서 신청';
  if (block) { page.replaceChildren(backLink(), head, el('p', { class: 'notice' }, block)); return; }

  const questions = c.questions ?? [];
  const must = () => el('span', { class: 'must' }, ' 필수');
  const card = (label, input) => el('label', { class: 'form-card' }, el('span', {}, ...label), input);
  const msg = el('p', { class: 'error', role: 'alert' });
  const button = el('button', { class: 'primary' }, '제출하기');
  const form = el('form', { class: 'form answer-form' },
    card(['학번', must()], el('input', { name: 'student_no', required: true, inputmode: 'numeric', pattern: '[0-9]{4,10}', title: '숫자 4~10자리', placeholder: '20315', autocomplete: 'off' })),
    card([c.is_team ? '대표 이름' : '이름', must()], el('input', { name: 'name', required: true, maxlength: 20, autocomplete: 'name' })),
    c.is_team && card(['팀원 학번과 이름', must()], el('textarea', { name: 'members', required: true, maxlength: 200, rows: 2, placeholder: '20316 김하나, 20317 이두리' })),
    ...answerFields(questions),
    !questions.length && card(['하고 싶은 말'], el('textarea', { name: 'message', maxlength: 500, rows: 3 })),
    el('label', { class: 'check' }, el('input', { type: 'checkbox', name: 'agree', required: true }),
      '대회 운영을 위해 담당 선생님과 관리자가 학번, 이름, 답변을 보는 것에 동의 (동의하지 않으면 사이트 신청 불가)'),
    msg, button);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    button.disabled = true; msg.textContent = '';
    try {
      const body = { student_no: f.get('student_no'), name: f.get('name'), members: f.get('members') ?? '', message: f.get('message') ?? '', agree: f.has('agree'), answers: readAnswers(questions, f) };
      const { code } = await api(`/contests/${id}/apply`, { method: 'POST', body });
      const done = el('section', { class: 'done', tabindex: -1 }, el('h2', {}, '신청 완료'),
        el('p', {}, '신청 번호 꼭 적어 두기. 확인·취소할 때 필요, 다시 보기 불가'),
        el('p', { class: 'code' }, code),
        el('p', {}, el('a', { href: '/' }, '대회 목록 보기')));
      form.replaceWith(done); done.focus();
    } catch (err) { msg.textContent = err.message; button.disabled = false; }
  });
  page.replaceChildren(backLink(), head, form);
}

try {
  const { contest, today } = await api(`/contests/${encodeURIComponent(id)}`);
  render(contest, today);
} catch (e) {
  page.replaceChildren(el('h1', {}, e.message), el('p', {}, el('a', { href: '/' }, '대회 목록 보기')));
}
