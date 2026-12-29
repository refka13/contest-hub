import { api, applyBlock, backLink, day, dday, el, hostName } from './common.js';
import { afterLogin } from './account.js';
import { answerFields, partField, partOf, readAnswers, showPart } from './questions.js';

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
  const part = partOf(questions);
  const others = questions.filter((q) => q !== part);
  const fields = answerFields(others);
  const must = () => el('span', { class: 'must' }, ' 필수');
  const card = (label, input) => el('label', { class: 'form-card' }, el('span', {}, ...label), input);
  const msg = el('p', { class: 'error', role: 'alert' });
  const button = el('button', { class: 'primary' }, '제출하기');
  // 부문이 있는 대회는 부문을 고른 뒤에 나머지 칸이 나옵니다.
  const rest = el('div', { class: 'form-rest', hidden: Boolean(part) },
    card(['학번', must()], el('input', { name: 'student_no', required: true, inputmode: 'numeric', pattern: '[0-9]{4,10}', title: '숫자 4~10자리', placeholder: '20315', autocomplete: 'off' })),
    card([c.is_team ? '대표 이름' : '이름', must()], el('input', { name: 'name', required: true, maxlength: 20, autocomplete: 'name' })),
    c.is_team && card(['팀원 학번과 이름', must()], el('textarea', { name: 'members', required: true, maxlength: 200, rows: 2, placeholder: '20316 김하나, 20317 이두리' })),
    ...fields,
    others.every((q) => q.type === 'notice') && card(['하고 싶은 말'], el('textarea', { name: 'message', maxlength: 500, rows: 3 })),
    el('label', { class: 'check' }, el('input', { type: 'checkbox', name: 'agree', required: true }),
      '대회 운영을 위해 대회 담당자와 관리자가 학번, 이름, 답변을 보는 것에 동의 (동의하지 않으면 사이트 신청 불가)'),
    msg, button);
  const pick = (name) => {
    showPart(others, fields, name);
    rest.hidden = false;
    rest.classList.remove('open'); void rest.offsetWidth; rest.classList.add('open'); // 부문을 바꿀 때마다 다시 펼칩니다.
  };
  const form = el('form', { class: 'form answer-form' }, part && partField(part, pick), rest);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    button.disabled = true; msg.textContent = '';
    try {
      const body = { student_no: f.get('student_no'), name: f.get('name'), members: f.get('members') ?? '', message: f.get('message') ?? '', agree: f.has('agree'), answers: readAnswers(questions, f) };
      await api(`/contests/${id}/apply`, { method: 'POST', body });
      const done = el('section', { class: 'done', tabindex: -1 }, el('h2', {}, '신청 완료'),
        el('p', {}, '확인과 취소는 내 신청에서. 신청할 때 쓴 구글 계정으로 로그인'),
        el('p', {}, el('a', { href: '/my' }, '내 신청 보기')),
        el('p', {}, el('a', { href: '/' }, '대회 목록 보기')));
      form.replaceWith(done); done.focus();
    } catch (err) { msg.textContent = err.message; button.disabled = false; }
  });
  const spot = el('div', {});
  page.replaceChildren(backLink(), head, spot);
  afterLogin(spot, '구글로 로그인하면 신청 가능. 확인과 취소는 같은 계정으로', () => spot.replaceWith(form));
}

try {
  const { contest, today } = await api(`/contests/${encodeURIComponent(id)}`);
  render(contest, today);
} catch (e) {
  page.replaceChildren(backLink(), el('h1', {}, e.message));
}
