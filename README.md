# 대회 게시판

교내대회를 올리고 신청받으며, 교외대회(콘테스트코리아의 문학, 과학·IT, 아이디어 분야)를 모아 보여주는 학교 프로젝트입니다.

## 실행
1. `npm install`
2. `.env.example`을 `.env`로 복사하고 `ADMIN_PASSWORD`를 정합니다.
3. `npm start` 후 http://localhost:3100 (관리자: /admin)

Supabase를 쓰려면 `schema.sql`을 실행하고 `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`를 넣습니다. 비워 두면 `data/db.json`에 저장합니다.
