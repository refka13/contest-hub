# 대회 게시판

교내대회를 올리고 신청받으며, 교외대회(콘테스트코리아의 문학, 과학·IT, 아이디어 분야)를 모아 보여주는 학교 프로젝트입니다.

## 실행
1. `npm install`
2. `.env.example`을 `.env`로 복사하고 `ADMIN_PASSWORD`를 정합니다.
3. `npm start` 후 http://localhost:3100 (관리자: /admin)

Supabase를 쓰려면 `schema.sql`을 실행하고 `supabase/functions/contest-store`를 JWT 확인 없이 배포한 뒤 `SUPABASE_URL`, `STORE_SECRET`(무작위 32자 이상)을 넣습니다. 비워 두면 `data/db.json`에 저장합니다.

구글 로그인을 쓰려면 Google Cloud에서 웹 애플리케이션용 OAuth 클라이언트를 만들고 사이트 주소를 "승인된 JavaScript 원본"에 넣은 뒤, 클라이언트 ID를 `GOOGLE_CLIENT_ID`에 넣습니다. 비워 두면 로그인 버튼이 안 보이고 나머지는 그대로 됩니다.

신청 알림 메일은 `mail-script.gs`를 script.google.com에 넣고 웹 앱(실행: 나, 액세스: 모든 사용자)으로 배포한 뒤, 그 주소를 `MAIL_SCRIPT_URL`에 넣으면 켜집니다. 비워 두면 메일만 안 갑니다.
