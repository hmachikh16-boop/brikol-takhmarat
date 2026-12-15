-- ============================================================================
-- بريكول تخمارت × Supabase
-- شغّل هاد السكريبت فـ Supabase: SQL Editor → New query → Run
-- ============================================================================

-- الحرفيين (الكتالوغ العام)
create table if not exists public.artisans (
  id           text primary key,
  name         text not null,
  phone        text not null,
  specialty    text not null,
  city         text not null default '',
  neighborhood text not null default '',
  experience   integer not null default 0,
  competence   integer not null default 3,
  reputation   real not null default 0,
  reviews      integer not null default 0,
  status       text not null default 'available',
  verified     integer not null default 0,
  bio          text not null default '',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- التقييمات (من التطبيق)
create table if not exists public.ratings (
  id         uuid primary key default gen_random_uuid(),
  artisan_id text not null,
  device_id  text not null,
  user_name  text not null,
  rating     integer not null check (rating between 1 and 5),
  comment    text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (artisan_id, device_id)
);

-- الشكاوي (من التطبيق)
create table if not exists public.complaints (
  id           uuid primary key default gen_random_uuid(),
  artisan_id   text,
  artisan_name text not null default '',
  client_name  text not null,
  client_phone text not null,
  message      text not null,
  device_id    text not null default '',
  status       text not null default 'new',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- طلبات الخدمة (من التطبيق)
create table if not exists public.requests (
  id           uuid primary key default gen_random_uuid(),
  client_name  text not null,
  client_phone text not null,
  specialty    text not null default '',
  city         text not null default '',
  message      text not null,
  device_id    text not null default '',
  status       text not null default 'new',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- ============================================================================
-- الأمان (RLS)
-- التطبيق فالتليفون كيدخل بـ anon key: يقرا غير الحرفيين، ويكتب غير تقييم/شكوى.
-- لوحة التحكم فالحاسوب كتستعمل service_role key (سرية، كتبقى غير فالحاسوب).
-- ============================================================================
alter table public.artisans enable row level security;
alter table public.ratings enable row level security;
alter table public.complaints enable row level security;
alter table public.requests enable row level security;

drop policy if exists "public read artisans" on public.artisans;
create policy "public read artisans" on public.artisans
  for select using (true);

drop policy if exists "public insert ratings" on public.ratings;
create policy "public insert ratings" on public.ratings
  for insert with check (rating between 1 and 5 and length(user_name) between 1 and 60);

drop policy if exists "public insert complaints" on public.complaints;
create policy "public insert complaints" on public.complaints
  for insert with check (length(client_name) >= 2 and length(message) >= 10);

-- ما كاين حتى سياسة select/update/delete للـ anon: التطبيق ما كيقراش التقييمات ولا الشكاوي.

-- الصلاحيات (باش يخدم مهما كان وضع checkboxes وقت الإنشاء)
grant usage on schema public to anon, authenticated;
grant select on public.artisans to anon;
grant insert on public.ratings to anon;
grant insert on public.complaints to anon;
grant insert on public.requests to anon;

drop policy if exists "public insert requests" on public.requests;
create policy "public insert requests" on public.requests
  for insert with check (length(client_name) >= 2 and length(message) >= 5);

-- صلاحيات لوحة التحكم (المفتاح السري)
grant usage on schema public to service_role;
grant all on public.artisans to service_role;
grant all on public.ratings to service_role;
grant all on public.complaints to service_role;
grant all on public.requests to service_role;

-- ============================================================================
-- تعليقات التقييمات العلنية (للتطبيق) — بلا معرّف الهاتف
-- ============================================================================
create or replace view public.public_reviews as
  select artisan_id, user_name, rating, comment, created_at
  from public.ratings;

grant select on public.public_reviews to anon;

-- ============================================================================
-- تم! من بعد:
-- 1. Project Settings → API: خد URL و anon public key و service_role key.
-- 2. حطهم فإعدادات لوحة التحكم (الحاسوب).
-- 3. الـ anon key كيتضمن فالتطبيق وقت البناء.
-- ============================================================================
