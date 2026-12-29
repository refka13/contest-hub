import { el } from './common.js';

// 신청자 표와 엑셀용 파일입니다. 관리자 화면과 담당자 화면이 함께 씁니다.
export function applicantTable(c, rows) {
  // 질문을 나중에 고쳐도 예전 답변이 사라지지 않게, 지금 질문 뒤에 예전 질문도 붙입니다.
  const asked = new Map((c.questions ?? []).filter((q) => q.type !== 'notice').map((q) => [q.id, q.label]));
  for (const r of rows) for (const a of r.answers ?? []) if (!asked.has(a.id)) asked.set(a.id, a.label);
  for (const r of rows) for (const a of r.answers ?? []) r[`q:${a.id}`] = a.value;
  const cols = [['student_no', '학번'], ['name', '이름'], ['members', '팀원'], ['message', '하고 싶은 말'], ...[...asked].map(([id, label]) => [`q:${id}`, label])]
    .filter(([k]) => !['members', 'message'].includes(k) || rows.some((r) => r[k]));
  const download = () => {
    // =, +, -, @로 시작하는 칸은 엑셀이 수식으로 실행하지 않게 막습니다.
    const cell = (v) => `"${String(v ?? '').replace(/^(?=[=+\-@\t\r])/, "'").replaceAll('"', '""')}"`;
    const csv = [cols.map(([, l]) => cell(l)), ...rows.map((r) => cols.map(([k]) => cell(r[k])))].map((r) => r.join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv' }));
    el('a', { href: url, download: `${c.title} 신청자.csv` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return [
    el('h2', {}, `${c.title} 신청자 ${rows.length}건`),
    rows.length ? el('div', { class: 'scroll' }, el('table', {},
      el('thead', {}, el('tr', {}, ...cols.map(([, l]) => el('th', {}, l)))),
      el('tbody', {}, ...rows.map((r) => el('tr', {}, ...cols.map(([k]) => el('td', {}, r[k] ?? ''))))))) : el('p', {}, '신청한 학생 없음'),
    rows.length ? el('button', { type: 'button', class: 'primary', onclick: download }, '엑셀로 받기') : '',
  ];
}
