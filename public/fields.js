import { el } from './common.js';

// 교내대회 입력 칸입니다. 관리자 페이지와 추가하기 페이지가 함께 씁니다.
const FIELDS = [
  ['title', '대회 이름', { required: true, maxlength: 100 }],
  ['category', '과목', { maxlength: 30, placeholder: '과학, 미술, 글쓰기' }],
  ['host', '담당', { maxlength: 60, placeholder: '과학부' }],
  ['target', '대상', { maxlength: 100, placeholder: '1~2학년' }],
  ['starts_on', '신청 시작일', { type: 'date' }],
  ['ends_on', '신청 마감일', { type: 'date', required: true }],
  ['event_info', '대회 날짜와 장소', { maxlength: 200 }],
  ['award', '상', { area: 2, maxlength: 300, placeholder: '최우수 1명, 우수 2명, 장려 3명' }],
  ['summary', '대회 소개', { area: 4, maxlength: 2000 }],
  ['submit_items', '제출할 것', { area: 2, maxlength: 500 }],
  ['criteria', '심사 기준', { area: 2, maxlength: 500 }],
  ['form_url', '양식 링크', { type: 'url', maxlength: 500, placeholder: '구글 드라이브 등 양식 파일 주소' }],
  ['contact', '문의', { maxlength: 100 }],
  ['capacity', '정원 (비우면 제한 없음)', { type: 'number', min: 1, max: 10000 }],
];

export function contestFields(c = {}) {
  return [...FIELDS.map(([name, label, { area, ...attrs }]) => {
    const input = el(area ? 'textarea' : 'input', { name, ...attrs, ...(area && { rows: area }) });
    input.value = c[name] ?? '';
    return el('label', {}, attrs.required ? `${label} (필수)` : label, input);
  }),
  el('label', { class: 'check' }, el('input', { type: 'checkbox', name: 'is_team', checked: c.is_team }), '팀으로 참가하는 대회 (정원은 팀 수로 세요)')];
}
export function contestValues(form) {
  const f = new FormData(form);
  return { ...Object.fromEntries(f), is_team: f.has('is_team') };
}
