-- Supabase SQL Editor에서 한 번 실행하세요.
create table if not exists public.contests (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('school', 'external')),
  status text not null default 'pending' check (status in ('pending', 'published', 'hidden')),
  title text not null,
  category text not null default '',
  host text not null default '',
  target text not null default '',
  starts_on date,
  ends_on date not null,
  event_info text not null default '',
  award text not null default '',
  summary text not null default '',
  submit_items text not null default '',
  criteria text not null default '',
  contact text not null default '',
  form_url text not null default '',
  capacity int check (capacity > 0),
  is_team boolean not null default false,
  source_id text unique,
  source_url text not null default '',
  fetched_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.contest_applications (
  id uuid primary key default gen_random_uuid(),
  contest_id uuid not null references public.contests(id) on delete cascade,
  student_no text not null,
  name text not null,
  members text not null default '',
  message text not null default '',
  code text not null unique,
  created_at timestamptz not null default now(),
  unique (contest_id, student_no)
);

-- 같은 브라우저는 대회마다 한 번만 셉니다.
create table if not exists public.contest_visits (
  contest_id uuid not null references public.contests(id) on delete cascade,
  visitor text not null,
  action text not null check (action in ('view', 'link')),
  created_at timestamptz not null default now(),
  primary key (contest_id, visitor, action)
);

create or replace view public.contest_counts with (security_invoker = true) as
select c.id as contest_id,
  (select count(*) from public.contest_visits v where v.contest_id = c.id and v.action = 'view') as viewers,
  (select count(*) from public.contest_visits v where v.contest_id = c.id and v.action = 'link') as linkers,
  (select count(*) from public.contest_applications a where a.contest_id = c.id) as applicants
from public.contests c;

-- 동시에 신청해도 정원을 넘지 않게 막습니다.
create or replace function public.check_contest_capacity() returns trigger
language plpgsql set search_path = '' as $$
declare cap int;
begin
  select capacity into cap from public.contests where id = new.contest_id for update;
  if cap is not null and
     (select count(*) from public.contest_applications where contest_id = new.contest_id) >= cap then
    raise exception 'CONTEST_FULL';
  end if;
  return new;
end $$;

drop trigger if exists contest_capacity on public.contest_applications;
create trigger contest_capacity before insert on public.contest_applications
for each row execute function public.check_contest_capacity();

-- 정책을 만들지 않아서 서버(서비스 롤)만 읽고 쓸 수 있습니다.
alter table public.contests enable row level security;
alter table public.contest_applications enable row level security;
alter table public.contest_visits enable row level security;
revoke all on public.contests, public.contest_applications, public.contest_visits, public.contest_counts from anon, authenticated;
grant all on public.contests, public.contest_applications, public.contest_visits, public.contest_counts to service_role;

-- contest-store 함수가 연결을 허락한 서버의 비밀값 해시입니다. STORE_SECRET을 바꾸면 이 행을 지우세요.
create table if not exists public.contest_store_auth (
  id int primary key check (id = 1),
  secret_hash text not null
);
alter table public.contest_store_auth enable row level security;
revoke all on public.contest_store_auth from anon, authenticated;
grant all on public.contest_store_auth to service_role;

-- 교내대회 양식 파일(3MB까지)입니다. contests.form_file에는 파일 이름만 둡니다.
alter table public.contests add column if not exists form_file text not null default '';
create table if not exists public.contest_files (
  contest_id uuid primary key references public.contests(id) on delete cascade,
  name text not null,
  data text not null check (length(data) <= 4200000),
  created_at timestamptz not null default now()
);
alter table public.contest_files enable row level security;
revoke all on public.contest_files from anon, authenticated;
grant all on public.contest_files to service_role;

-- 양식(form)과 포스터(poster)를 따로 저장합니다. contests.poster에는 그림이 바뀔 때마다 달라지는 표시만 둡니다.
alter table public.contests add column if not exists poster text not null default '';
alter table public.contest_files add column if not exists slot text not null default 'form' check (slot in ('form', 'poster'));
alter table public.contest_files drop constraint if exists contest_files_pkey;
alter table public.contest_files add primary key (contest_id, slot);

-- 신청서 질문과 답변입니다.
alter table public.contests add column if not exists questions jsonb not null default '[]';
alter table public.contest_applications add column if not exists answers jsonb not null default '[]';

-- 담당자 비밀번호를 바꿔서 저장한 값입니다.
alter table public.contests add column if not exists manage_hash text not null default '';

-- 대회에 같이 나갈 팀원 모집 글과 신청입니다.
create table if not exists public.team_posts (
  id uuid primary key default gen_random_uuid(),
  contest_id uuid not null references public.contests(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'published', 'hidden')),
  closed boolean not null default false,
  topic text not null,
  notice text not null,
  quest text not null,
  grade int not null check (grade between 1 and 3),
  grades int[] not null,
  owner_done text not null default '',
  size int not null check (size between 1 and 5),
  until date not null,
  idea text not null,
  team_notice text not null default '',
  student_no text not null,
  name text not null,
  code text not null unique,
  created_at timestamptz not null default now(),
  unique (contest_id, student_no)
);
create table if not exists public.team_requests (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.team_posts(id) on delete cascade,
  status text not null default 'waiting' check (status in ('waiting', 'accepted', 'member', 'rejected', 'removed', 'left')),
  student_no text not null,
  name text not null,
  grade int not null check (grade between 1 and 3),
  answer text not null,
  code text not null unique,
  decided_at timestamptz,
  opened_at timestamptz,
  created_at timestamptz not null default now(),
  unique (post_id, student_no)
);
alter table public.team_requests add column if not exists comment text not null default '';
-- 모집 글을 본 브라우저 기록입니다(조회수).
create table if not exists public.team_interests (
  post_id uuid not null references public.team_posts(id) on delete cascade,
  visitor text not null,
  created_at timestamptz not null default now(),
  primary key (post_id, visitor)
);
create or replace view public.team_interest_counts with (security_invoker = true) as
select post_id, count(*)::int as n from public.team_interests group by post_id;
alter table public.team_interests enable row level security;
alter table public.team_posts enable row level security;
alter table public.team_requests enable row level security;
revoke all on public.team_posts, public.team_requests, public.team_interests, public.team_interest_counts from anon, authenticated;
grant all on public.team_posts, public.team_requests, public.team_interests, public.team_interest_counts to service_role;

-- 구글 계정에 묶어 둔 팀 번호입니다. account는 구글 계정 번호를 되돌릴 수 없게 바꾼 값입니다.
create table if not exists public.account_codes (
  account text not null,
  code text not null,
  created_at timestamptz not null default now(),
  primary key (account, code)
);
alter table public.account_codes enable row level security;
revoke all on public.account_codes from anon, authenticated;
grant all on public.account_codes to service_role;

-- 교내대회 결과입니다. 누구나 볼 수 있어서 학번은 넣지 않습니다.
alter table public.contests add column if not exists winners text not null default '';
alter table public.contests add column if not exists selected text not null default '';
