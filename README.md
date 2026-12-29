# 대회 게시판

교내대회를 올리고 신청받으며, 교외대회(콘테스트코리아의 문학, 과학·IT, 아이디어 분야)를 모아 보여주는 학교 프로젝트입니다.

## 실행
1. `npm install`
2. `.env.example`을 `.env`로 복사하고 `ADMIN_PASSWORD`를 정합니다.
3. `npm start` 후 http://localhost:3100 (관리자: /admin)

Supabase를 쓰려면 `schema.sql`을 실행하고 `supabase/functions/contest-store`를 JWT 확인 없이 배포한 뒤 `SUPABASE_URL`, `STORE_SECRET`(무작위 32자 이상)을 넣습니다. 비워 두면 `data/db.json`에 저장합니다.
