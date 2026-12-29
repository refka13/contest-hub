import { api, el, day, dday, tag, visitor, subject, awardLine, hostName } from './common.js';

const page = document.getElementById('page');
const id = new URLSearchParams(location.search).get('id') ?? '';
const count = (action) => {
  const v = visitor();
  return v ? api(`/contests/${id}/visit`, { method: 'POST', body: { visitor: v, action } }).catch(() => {}) : null;
};
const lines = (label, value) => value && [el('h2', {}, label), el('p', { class: 'pre' }, value)];

function applyForm(c) {
  const msg = el('p', { class: 'error', role: 'alert' });
  const button = el('button', { class: 'primary' }, '신청하기');
  const form = el('form', { class: 'form', id: 'apply' },
    el('h2', {}, '신청하기'),
    el('label', {}, '학번', el('input', { name: 'student_no', required: true, inputmode: 'numeric', pattern: '[0-9]{4,10}', title: '숫자 4~10자리', placeholder: '20315', autocomplete: 'off' })),
    el('label', {}, c.is_team ? '대표 이름' : '이름', el('input', { name: 'name', required: true, maxlength: 20, autocomplete: 'name' })),
    c.is_team && el('label', {}, '팀원 학번과 이름', el('textarea', { name: 'members', required: true, maxlength: 200, rows: 2, placeholder: '20316 김하나, 20317 이두리' })),
    el('label', {}, '하고 싶은 말 (선택)', el('textarea', { name: 'message', maxlength: 500, rows: 3 })),
    el('label', { class: 'check' }, el('input', { type: 'checkbox', name: 'agree', required: true }),
      '대회 운영을 위해 학번과 이름을 담당 선생님과 관리자가 보는 것에 동의해요. 동의하지 않으면 사이트에서 신청할 수 없어요.'),
    msg, button);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    button.disabled = true; msg.textContent = '';
    try {
      const { code } = await api(`/contests/${id}/apply`, { method: 'POST', body: { ...Object.fromEntries(f), agree: f.has('agree') } });
      const done = el('section', { class: 'done', tabindex: -1 },
        el('h2', {}, '신청했어요'),
        el('p', {}, '신청 번호를 꼭 적어 두세요. 확인하거나 취소할 때 필요하고, 다시 볼 수 없어요.'),
        el('p', { class: 'code' }, code),
        c.submit_items && el('p', {}, `제출할 것: ${c.submit_items}`));
      form.replaceWith(done); done.focus();
    } catch (err) { msg.textContent = err.message; button.disabled = false; }
  });
  return form;
}

// 목록에서 왔으면 보던 자리로, 링크로 바로 들어왔으면 목록 첫 화면으로 갑니다.
function backLink() {
  return el('a', { class: 'back', href: '/', onclick: (e) => {
    if (history.length > 1 && document.referrer.startsWith(`${location.origin}/`)) { e.preventDefault(); history.back(); }
  } }, '← 뒤로가기');
}

function render(c, today) {
  document.title = `${c.title} | 대회 게시판`;
  const school = c.kind === 'school';
  const before = c.starts_on && c.starts_on > today;
  const over = c.ends_on < today;
  const full = c.capacity && c.applicants >= c.capacity;
  const unit = c.is_team ? '팀' : '명';
  // 교외대회는 "참가비: 무료"처럼 적힌 줄을 표로 옮기고 나머지는 소개로 보여 줍니다.
  const labeled = {};
  const plain = (text) => school ? text : text.split('\n').filter((line) => {
    const m = line.match(/^(참가비|접수 방법|양식): (.+)$/);
    if (m) labeled[m[1]] = m[2];
    return !m;
  }).join('\n');
  const intro = plain(c.summary);
  const items = plain(c.submit_items);
  const facts = [
    ['대상', c.kind === 'school' && c.target],
    ['참가 방식', school && (c.is_team ? '팀으로 참가' : '혼자 참가')],
    ['접수 기간', `${c.starts_on ? `${day(c.starts_on)}부터 ` : ''}${day(c.ends_on)}까지`],
    ['대회 날짜', c.event_info],
    ['참가비', labeled['참가비']],
    ['접수 방법', labeled['접수 방법']],
    ['신청 현황', school && `${c.applicants}${unit} 신청${c.capacity ? `, 정원 ${c.capacity}${unit}` : ''}`],
    ['문의', c.contact],
  ].filter(([, v]) => v);

  page.replaceChildren(...[
    backLink(),
    el('p', { class: 'meta' }, tag(c), el('strong', {}, dday(c, today)), subject(c.category)),
    el('h1', {}, c.title),
    c.host && el('p', { class: 'muted' }, hostName(c)),
    intro && el('p', { class: 'intro pre' }, intro),
    c.award && el('section', { class: 'certificate' }, el('h2', {}, '상'), el('p', { class: 'pre' }, awardLine(c))),
    el('dl', {}, ...facts.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)])),
    el('section', { class: 'prepare' }, el('h2', {}, '준비할 것'),
      el('dl', {}, ...[['제출할 것', items || (school ? '' : '원문에서 확인')], ['필요한 양식', labeled['양식'] || (school ? (c.form_url ? '아래 버튼으로 받기' : '') : '원문에서 확인')]]
        .map(([k, v]) => [k, v || '따로 없어요']).flatMap(([k, v]) => [el('dt', {}, k), el('dd', { class: 'pre' }, v)]))),
    lines('심사 기준', c.criteria),
    c.form_url && el('p', {}, el('a', { class: 'button', href: c.form_url, target: '_blank', rel: 'noopener' }, '양식 받기')),
    !school && el('section', {},
      el('p', {}, '양식 파일과 자세한 내용은 원문에서 볼 수 있어요. 신청하기 전에 꼭 확인하세요.'),
      el('a', { class: 'button primary', href: c.source_url, target: '_blank', rel: 'noopener', onclick: () => count('link') }, '콘테스트코리아에서 보고 신청하기')),
    school && (over ? el('p', { class: 'notice' }, '신청이 마감됐어요.')
      : before ? el('p', { class: 'notice' }, `${day(c.starts_on)}부터 신청할 수 있어요.`)
      : full ? el('p', { class: 'notice' }, '정원이 다 찼어요.') : applyForm(c)),
    school && el('p', {}, el('a', { href: '/my' }, '이미 신청했다면 확인하거나 취소하기')),
    el('p', { class: 'muted' }, `${c.viewers}명 조회`),
  ].flat().filter(Boolean));
}

try {
  await count('view');
  const { contest, today } = await api(`/contests/${encodeURIComponent(id)}`);
  render(contest, today);
} catch (e) {
  page.replaceChildren(el('h1', {}, e.message), el('p', {}, el('a', { href: '/' }, '대회 목록 보기')));
}
