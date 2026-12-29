// script.google.com에 넣는 코드입니다. 웹 앱으로 배포한 주소를 MAIL_SCRIPT_URL에 넣습니다.
const SITE = 'https://contest-hub-qrvh.onrender.com';

function doPost(e) {
  const ticket = String((e && e.parameter && e.parameter.ticket) || '');
  if (!/^[0-9a-f-]{36}$/.test(ticket)) return ContentService.createTextOutput('no');
  // 사이트가 방금 만든 번호일 때만 받는 주소를 알려 줍니다.
  const res = UrlFetchApp.fetch(SITE + '/api/mail/' + ticket, { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) return ContentService.createTextOutput('no');
  const mail = JSON.parse(res.getContentText());
  MailApp.sendEmail({
    to: mail.to,
    name: '대회 게시판',
    subject: '[대회 게시판] 새 팀 신청 1건',
    body: '모집 글: ' + mail.topic + '\n\n새 신청 1건. 내 팀 보기에서 확인\n' + SITE + '/team\n\n메일을 그만 받으려면 내 팀 보기에서 메일 주소 지우기',
  });
  return ContentService.createTextOutput('ok');
}
