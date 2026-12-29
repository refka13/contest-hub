import { el } from './common.js';
import { questionEditor } from './questions.js';

const FILE_TYPES = '.hwp,.hwpx,.doc,.docx,.pdf,.xls,.xlsx,.ppt,.pptx,.jpg,.jpeg,.png';
const FILE_MB = 3;

// 교내대회 입력 칸입니다. 관리자 페이지와 추가하기 페이지가 함께 씁니다.
const FIELDS = [
  ['title', '대회 이름', { required: true, maxlength: 100 }],
  ['category', '분야', { required: true, maxlength: 30, placeholder: '과학, 코딩, 독서, 체육' }],
  ['host', '담당자·담당 부서', { maxlength: 60, placeholder: '김대신 선생님, 과학부, 도서부 동아리' }],
  ['starts_on', '신청 시작일', { type: 'date' }],
  ['ends_on', '신청 마감일', { type: 'date', required: true }],
  ['event_info', '대회 날짜', { maxlength: 200, placeholder: '1월 20일 (수) 7교시' }],
  ['award', '상', { area: 2, maxlength: 300, placeholder: '최우수 1명, 우수 2명, 장려 3명' }],
  ['summary', '대회 소개', { area: 4, maxlength: 2000 }],
  ['submit_items', '제출할 것', { area: 2, maxlength: 500 }],
  ['contact', '문의', { maxlength: 100 }],
  ['capacity', '정원 (비우면 제한 없음)', { type: 'number', min: 1, max: 10000 }],
];

function input(name, value = '', { area, ...attrs }) {
  const node = el(area ? 'textarea' : 'input', { name, ...attrs, ...(area && { rows: area }) });
  node.value = value ?? '';
  return node;
}

// 포스터는 고르자마자 줄여서 미리 보여 줍니다. 줄인 그림을 칸에 기억해 두었다가 보낼 때 씁니다.
function posterField(c) {
  const note = el('p', { class: 'muted', role: 'status' });
  const shown = el('img', { class: 'poster-preview', alt: '고른 포스터 미리보기', hidden: true });
  const pick = el('input', { type: 'file', name: 'poster_file', accept: 'image/*', onchange: () => {
    pick.ready = pick.files[0] ? shrink(pick.files[0]) : null;
    shown.hidden = true; note.textContent = '';
    pick.ready?.then((url) => { shown.src = url; shown.hidden = false; }, (e) => { note.textContent = e.message; });
  } });
  return el('fieldset', {}, el('legend', {}, '포스터'),
    el('p', { class: 'muted' }, '대회 목록과 대회 페이지에 표시'),
    el('label', {}, c.poster ? '포스터 바꾸기' : '포스터 올리기', pick), note, shown,
    c.poster && el('label', { class: 'check' }, el('input', { type: 'checkbox', name: 'remove_poster' }), '올린 포스터 지우기'));
}
async function shrink(file) {
  const bad = '열 수 없는 사진. JPG나 PNG만 가능';
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error(bad); });
  const scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
  const canvas = el('canvas', { width: Math.max(1, Math.round(bitmap.width * scale)), height: Math.max(1, Math.round(bitmap.height * scale)) });
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85);
}

// 이 비밀번호를 아는 사람은 이 대회의 신청자만 볼 수 있습니다.
function managerField(c) {
  const password = el('input', { type: 'password', name: 'manage_password', minlength: 8, maxlength: 72, autocomplete: 'new-password' });
  return el('fieldset', {}, el('legend', {}, '담당자 비밀번호'),
    el('p', { class: 'muted' }, '대회 페이지의 담당자 메뉴에서 신청자를 보고 엑셀로 받을 때 사용. 다른 곳에서 쓰는 비밀번호는 피하기'),
    el('label', {}, c.can_manage ? '비밀번호 바꾸기 (비우면 그대로)' : '비밀번호 (8자 이상, 비우면 관리자만 확인 가능)', password),
    el('label', { class: 'check' }, el('input', { type: 'checkbox', onchange: (e) => { password.type = e.target.checked ? 'text' : 'password'; } }), '비밀번호 보기'));
}

export function contestFields(c = {}) {
  return [...FIELDS.map(([name, label, attrs]) => el('label', {}, attrs.required ? `${label} (필수)` : label, input(name, c[name] ?? '', attrs))),
    el('label', { class: 'check' }, el('input', { type: 'checkbox', name: 'is_team', checked: c.is_team }), '팀으로 참가하는 대회 (정원은 팀 수 기준)'),
    posterField(c),
    el('fieldset', {}, el('legend', {}, '양식'),
      el('p', { class: 'muted' }, `드라이브 주소 또는 파일. 한글, 워드, PDF, 엑셀, PPT, 사진 ${FILE_MB}MB까지 가능`),
      el('label', {}, '드라이브 주소', input('form_url', c.form_url, { type: 'url', maxlength: 500, placeholder: 'https://drive.google.com/...' })),
      el('label', {}, c.form_file ? `파일 바꾸기 (지금: ${c.form_file})` : '파일 올리기', el('input', { type: 'file', name: 'file', accept: FILE_TYPES })),
      c.form_file && el('label', { class: 'check' }, el('input', { type: 'checkbox', name: 'remove_file' }), '올린 파일 지우기')),
    questionEditor(c.questions), managerField(c)];
}

const base64 = (file) => new Promise((done, fail) => {
  const r = new FileReader();
  r.onload = () => done(r.result.slice(r.result.indexOf(',') + 1));
  r.onerror = () => fail(new Error('파일 읽기 실패. 다시 선택 필요'));
  r.readAsDataURL(file);
});
export async function contestValues(form) {
  const f = new FormData(form);
  const file = f.get('file');
  if (file?.size > FILE_MB * 1024 * 1024) throw new Error(`파일 크기 초과. ${FILE_MB}MB까지 가능, 큰 파일은 드라이브 주소로 입력`);
  const poster = await form.elements.poster_file.ready;
  f.delete('poster_file');
  return {
    ...Object.fromEntries(f), poster: poster ? poster.slice(poster.indexOf(',') + 1) : null, remove_poster: f.has('remove_poster'), is_team: f.has('is_team'), questions: form.querySelector('.question-editor').read(), remove_file: f.has('remove_file'),
    file: file?.name ? { name: file.name, data: await base64(file) } : null,
  };
}
