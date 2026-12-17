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
  featured     integer not null default 0,
  can_sell     integer not null default 0,
  badges       text not null default '',
  bio          text not null default '',
  avatar       text not null default '',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- إلا كان الجدول قديم: نزيدو عمود التميز والامتيازات
alter table public.artisans add column if not exists featured integer not null default 0;
alter table public.artisans add column if not exists badges text not null default '';
alter table public.artisans add column if not exists can_sell integer not null default 0;
alter table public.artisans add column if not exists avatar text not null default '';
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
-- طلبات تسجيل الحرفيين
-- ============================================================================
create table if not exists public.applications (
  id           uuid primary key default gen_random_uuid(),
  device_id    text not null default '',
  name         text not null,
  phone        text not null,
  specialty    text not null default '',
  city         text not null default '',
  neighborhood text not null default '',
  experience   integer not null default 0,
  bio          text not null default '',
  avatar       text not null default '',
  status       text not null default 'new',
  artisan_id   text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

alter table public.applications add column if not exists avatar text not null default '';

alter table public.applications enable row level security;

drop policy if exists "public insert applications" on public.applications;
create policy "public insert applications" on public.applications
  for insert with check (length(name) >= 2 and length(phone) >= 6);

grant insert on public.applications to anon;
grant all on public.applications to service_role;

-- الحالة العلنية للطلب (للتطبيق): كيعرف غير id
create or replace view public.public_application_status as
  select id, status, artisan_id from public.applications;

grant select on public.public_application_status to anon;

-- استرجاع الطلب بمعرّف الهاتف (إلا تمسحت داتا التطبيق)
drop function if exists public.my_application(text);
create function public.my_application(p_device text)
returns table(id uuid, status text, artisan_id text, name text)
language sql
security definer
set search_path = public
as $$
  select a.id, a.status, a.artisan_id, a.name
  from public.applications a
  where a.device_id = p_device
  order by a.created_at desc
  limit 1;
$$;

grant execute on function public.my_application(text) to anon;

-- ممنوع جوج طلبات من نفس الهاتف (بعد ما تحيد التكرار)
do $$
begin
  create unique index if not exists applications_device_unique
    on public.applications (device_id) where device_id <> '';
exception when others then
  raise notice 'ما تصاوبش الفهرس الفريد (كاينين طلبات مكررة) - حيد التكرار وعاود شغل هاد الجزء';
end $$;

-- ============================================================================
-- حذف التقييم ديالي (فـ 5 دقايق فقط)
-- ============================================================================
create or replace function public.delete_my_rating(p_id uuid, p_device text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_artisan text;
begin
  select artisan_id into v_artisan
  from public.ratings
  where id = p_id
    and device_id = p_device
    and created_at > now() - interval '5 minutes';

  if v_artisan is null then
    return;
  end if;

  delete from public.ratings where id = p_id;

  update public.artisans a
  set reputation = coalesce((select round(avg(r.rating)::numeric, 1) from public.ratings r where r.artisan_id = a.id), 0),
      reviews = (select count(*) from public.ratings r where r.artisan_id = a.id)
  where a.id = v_artisan;
end;
$$;

grant execute on function public.delete_my_rating(uuid, text) to anon;

-- ============================================================================
-- تبديل صورة البروفيل من التطبيق (الحرفي)
-- ============================================================================
create or replace function public.set_my_avatar(p_device text, p_avatar text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_artisan text;
begin
  -- غير الصور اللي فالتطبيق
  if p_avatar !~ '^assets/avatars/av-[0-9]{2}\.jpg$' then
    return;
  end if;
  select a.artisan_id into v_artisan
  from public.applications a
  where a.device_id = p_device and a.artisan_id is not null
  order by a.created_at desc
  limit 1;
  if v_artisan is null then
    return;
  end if;
  update public.artisans
  set avatar = p_avatar, updated_at = now()
  where id = v_artisan;
end;
$$;

grant execute on function public.set_my_avatar(text, text) to anon;

-- ============================================================================
-- صور الأعمال (Storage + جدول)
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('works', 'works', true)
on conflict (id) do nothing;

create table if not exists public.works (
  id         uuid primary key default gen_random_uuid(),
  artisan_id text not null,
  url        text not null,
  created_at timestamptz not null default now()
);

alter table public.works enable row level security;

drop policy if exists "public read works" on public.works;
create policy "public read works" on public.works
  for select using (true);

grant select on public.works to anon;
grant all on public.works to service_role;

-- قراءة الصور من الـ bucket العلني
drop policy if exists "public read works files" on storage.objects;
create policy "public read works files" on storage.objects
  for select using (bucket_id = 'works');

-- ============================================================================
-- المتجر: عتاد ومستلزمات الحرفيين
-- ============================================================================
create table if not exists public.products (
  id          text primary key,
  name        text not null,
  description text not null default '',
  price       text not null default '',
  phone       text not null default '',
  category    text not null default '',
  url         text not null default '',
  images      text not null default '[]',
  active      integer not null default 1,
  sold        integer not null default 0,
  seller_id   text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- إلا كان الجدول قديم: نزيدو عمود الصور الإضافية وحالة البيع
alter table public.products add column if not exists images text not null default '[]';
alter table public.products add column if not exists sold integer not null default 0;
alter table public.products add column if not exists seller_id text not null default '';

alter table public.products enable row level security;

drop policy if exists "public read products" on public.products;
create policy "public read products" on public.products
  for select using (true);

grant select on public.products to anon;
grant all on public.products to service_role;

-- ============================================================================
-- عروض المنتجات (الحرفي المفعّل ليه البيع كيبعث منتج من التطبيق)
-- ============================================================================
create table if not exists public.product_offers (
  id           uuid primary key default gen_random_uuid(),
  artisan_id   text not null default '',
  artisan_name text not null default '',
  phone        text not null default '',
  name         text not null,
  description  text not null default '',
  price        text not null default '',
  image_url    text not null default '',
  status       text not null default 'new',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

alter table public.product_offers add column if not exists image_url text not null default '';

alter table public.product_offers enable row level security;

-- التطبيق كيقدر غير يبعث عرض، والقراءة/الحذف للوحة (service_role)
drop policy if exists "public insert product offers" on public.product_offers;
create policy "public insert product offers" on public.product_offers
  for insert with check (length(name) >= 2);

grant insert on public.product_offers to anon;
grant all on public.product_offers to service_role;

-- التطبيق كيقدر يرفع صور العروض غير تحت مجلد offers/
drop policy if exists "public upload offer images" on storage.objects;
create policy "public upload offer images" on storage.objects
  for insert to anon with check (bucket_id = 'works' and name like 'offers/%');

-- ============================================================================
-- تم! من بعد:
-- 1. Project Settings → API: خد URL و anon public key و service_role key.
-- 2. حطهم فإعدادات لوحة التحكم (الحاسوب).
-- 3. الـ anon key كيتضمن فالتطبيق وقت البناء.
-- ============================================================================
