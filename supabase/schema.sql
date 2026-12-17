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
-- الأصدقاء والدردشة: حرفي مع حرفي، مستخدم مع مستخدم (بلا خلط)
-- ============================================================================
create table if not exists public.app_users (
  device_id  text primary key,
  code       text unique not null,
  name       text not null default '',
  avatar     text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.friendships (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('artisan', 'user')),
  requester  text not null,
  addressee  text not null,
  status     text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'blocked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (kind, requester, addressee)
);

create table if not exists public.messages (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('artisan', 'user')),
  sender     text not null,
  recipient  text not null,
  body       text not null,
  created_at timestamptz not null default now(),
  read_at    timestamptz
);

create index if not exists messages_pair_idx on public.messages (sender, recipient, created_at);
create index if not exists friendships_addressee_idx on public.friendships (addressee, status);

alter table public.app_users enable row level security;
alter table public.friendships enable row level security;
alter table public.messages enable row level security;
-- بلا سياسات للـ anon: كلشي كيدوز عبر الدوال الآمنة تحت

grant all on public.app_users to service_role;
grant all on public.friendships to service_role;
grant all on public.messages to service_role;

-- هوية الطالب: حرفي (إلا كان طلبو مقبول) ولا مستخدم عادي
create or replace function public._friend_me(p_device text)
returns table(p_kind text, p_ref text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_artisan text;
begin
  select a.artisan_id into v_artisan
  from public.applications a
  where a.device_id = p_device and a.artisan_id is not null and a.status = 'approved'
  order by a.created_at desc
  limit 1;
  if v_artisan is not null then
    return query select 'artisan'::text, v_artisan;
  else
    return query select 'user'::text, p_device;
  end if;
end;
$$;
revoke execute on function public._friend_me(text) from public;

-- تسجيل الهوية: كود صداقة + الاسم والصورة
create or replace function public.friend_register(p_device text, p_name text, p_avatar text)
returns table(code text, kind text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_ref text;
  v_code text;
  v_try int := 0;
begin
  if p_device is null or length(p_device) < 6 then
    raise exception 'device required';
  end if;
  select m.p_kind, m.p_ref into v_kind, v_ref from public._friend_me(p_device) m;
  select u.code into v_code from public.app_users u where u.device_id = p_device;
  if v_code is null then
    loop
      v_try := v_try + 1;
      v_code := 'BR-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 5));
      begin
        insert into public.app_users (device_id, code, name, avatar)
        values (p_device, v_code, left(coalesce(p_name, ''), 60), left(coalesce(p_avatar, ''), 200));
        exit;
      exception when unique_violation then
        if v_try > 5 then raise; end if;
      end;
    end loop;
  else
    update public.app_users
    set name = left(coalesce(p_name, ''), 60), avatar = left(coalesce(p_avatar, ''), 200), updated_at = now()
    where device_id = p_device;
  end if;
  return query select v_code, v_kind;
end;
$$;

-- إرسال طلب صداقة بالكود
create or replace function public.send_friend_request(p_device text, p_code text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_me text;
  v_target_device text;
  v_tkind text;
  v_target text;
begin
  select m.p_kind, m.p_ref into v_kind, v_me from public._friend_me(p_device) m;
  select u.device_id into v_target_device from public.app_users u where upper(u.code) = upper(trim(coalesce(p_code, '')));
  if v_target_device is null then return 'not_found'; end if;
  if v_target_device = p_device then return 'self'; end if;
  select m.p_kind, m.p_ref into v_tkind, v_target from public._friend_me(v_target_device) m;
  if v_tkind is distinct from v_kind then return 'mixed'; end if;
  if v_target = v_me then return 'self'; end if;
  if exists (
    select 1 from public.friendships f
    where f.kind = v_kind
      and ((f.requester = v_me and f.addressee = v_target) or (f.requester = v_target and f.addressee = v_me))
      and f.status = 'blocked'
  ) then return 'blocked'; end if;
  if exists (
    select 1 from public.friendships f
    where f.kind = v_kind
      and ((f.requester = v_me and f.addressee = v_target) or (f.requester = v_target and f.addressee = v_me))
      and f.status in ('pending', 'accepted')
  ) then return 'already'; end if;
  insert into public.friendships (kind, requester, addressee, status)
  values (v_kind, v_me, v_target, 'pending')
  on conflict (kind, requester, addressee) do update set status = 'pending', updated_at = now();
  return 'sent';
end;
$$;

-- إرسال طلب صداقة لحرفي مباشرة (من البروفيل) — للحرفيين فقط
create or replace function public.send_friend_request_artisan(p_device text, p_artisan text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_me text;
begin
  select m.p_kind, m.p_ref into v_kind, v_me from public._friend_me(p_device) m;
  if v_kind <> 'artisan' then return 'mixed'; end if;
  if p_artisan = v_me then return 'self'; end if;
  if not exists (select 1 from public.artisans a where a.id = p_artisan) then return 'not_found'; end if;
  if exists (
    select 1 from public.friendships f
    where f.kind = 'artisan'
      and ((f.requester = v_me and f.addressee = p_artisan) or (f.requester = p_artisan and f.addressee = v_me))
      and f.status = 'blocked'
  ) then return 'blocked'; end if;
  if exists (
    select 1 from public.friendships f
    where f.kind = 'artisan'
      and ((f.requester = v_me and f.addressee = p_artisan) or (f.requester = p_artisan and f.addressee = v_me))
      and f.status in ('pending', 'accepted')
  ) then return 'already'; end if;
  insert into public.friendships (kind, requester, addressee, status)
  values ('artisan', v_me, p_artisan, 'pending')
  on conflict (kind, requester, addressee) do update set status = 'pending', updated_at = now();
  return 'sent';
end;
$$;

-- قبول / رفض طلب
create or replace function public.respond_friend_request(p_device text, p_id uuid, p_accept boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_me text;
  v_id uuid;
begin
  select m.p_kind, m.p_ref into v_kind, v_me from public._friend_me(p_device) m;
  select f.id into v_id from public.friendships f
  where f.id = p_id and f.addressee = v_me and f.kind = v_kind and f.status = 'pending';
  if v_id is null then return false; end if;
  update public.friendships
  set status = case when p_accept then 'accepted' else 'declined' end, updated_at = now()
  where id = v_id;
  return true;
end;
$$;

-- لائحة الأصدقاء
create or replace function public.my_friends(p_device text)
returns table(friend_ref text, kind text, name text, avatar text, specialty text, unread integer, last_message text, last_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_me text;
begin
  select m.p_kind, m.p_ref into v_kind, v_me from public._friend_me(p_device) m;
  return query
  with fr as (
    select case when f.requester = v_me then f.addressee else f.requester end as other
    from public.friendships f
    where f.kind = v_kind and f.status = 'accepted' and (f.requester = v_me or f.addressee = v_me)
  )
  select
    fr.other,
    v_kind,
    coalesce(nullif(ar.name, ''), nullif(u.name, ''), 'حرفي'),
    coalesce(nullif(ar.avatar, ''), u.avatar, ''),
    coalesce(ar.specialty, ''),
    (select count(*)::int from public.messages m where m.kind = v_kind and m.sender = fr.other and m.recipient = v_me and m.read_at is null),
    (select m.body from public.messages m where m.kind = v_kind and ((m.sender = v_me and m.recipient = fr.other) or (m.sender = fr.other and m.recipient = v_me)) order by m.created_at desc limit 1),
    (select m.created_at from public.messages m where m.kind = v_kind and ((m.sender = v_me and m.recipient = fr.other) or (m.sender = fr.other and m.recipient = v_me)) order by m.created_at desc limit 1)
  from fr
  left join public.artisans ar on v_kind = 'artisan' and ar.id = fr.other
  left join public.app_users u on v_kind = 'user' and u.device_id = fr.other
  order by 8 desc nulls last, 3 asc;
end;
$$;

-- طلبات الصداقة (الواردة والمرسلة)
drop function if exists public.my_friend_requests(text);
create or replace function public.my_friend_requests(p_device text)
returns table(id uuid, kind text, direction text, from_ref text, name text, avatar text, specialty text, created_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_me text;
begin
  select m.p_kind, m.p_ref into v_kind, v_me from public._friend_me(p_device) m;
  return query
  select f.id, f.kind,
    case when f.addressee = v_me then 'in' else 'out' end,
    case when f.addressee = v_me then f.requester else f.addressee end,
    coalesce(nullif(ar.name, ''), nullif(u.name, ''), 'حرفي'),
    coalesce(nullif(ar.avatar, ''), u.avatar, ''),
    coalesce(ar.specialty, ''),
    f.created_at
  from public.friendships f
  left join public.artisans ar on f.kind = 'artisan' and ar.id = case when f.addressee = v_me then f.requester else f.addressee end
  left join public.app_users u on f.kind = 'user' and u.device_id = case when f.addressee = v_me then f.requester else f.addressee end
  where (f.addressee = v_me or f.requester = v_me) and f.kind = v_kind and f.status = 'pending'
  order by f.created_at desc;
end;
$$;

-- حالة العلاقة: none / outgoing / incoming / friends / blocked / blocked_by / me
create or replace function public.friend_state(p_device text, p_ref text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_me text;
  v_status text;
  v_who text;
begin
  select m.p_kind, m.p_ref into v_kind, v_me from public._friend_me(p_device) m;
  if p_ref is null or p_ref = '' then return 'none'; end if;
  if p_ref = v_me then return 'me'; end if;
  select f.status, f.requester into v_status, v_who
  from public.friendships f
  where f.kind = v_kind
    and ((f.requester = v_me and f.addressee = p_ref) or (f.requester = p_ref and f.addressee = v_me))
  order by f.updated_at desc
  limit 1;
  if v_status is null then return 'none'; end if;
  if v_status = 'accepted' then return 'friends'; end if;
  if v_status = 'blocked' then return case when v_who = v_me then 'blocked' else 'blocked_by' end; end if;
  if v_status = 'pending' then return case when v_who = v_me then 'outgoing' else 'incoming' end; end if;
  return 'none';
end;
$$;

-- إلغاء الطلب اللي بعثتو
create or replace function public.cancel_friend_request(p_device text, p_ref text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_me text;
  v_n int;
begin
  select m.p_kind, m.p_ref into v_kind, v_me from public._friend_me(p_device) m;
  delete from public.friendships f
  where f.kind = v_kind and f.requester = v_me and f.addressee = p_ref and f.status = 'pending';
  get diagnostics v_n = row_count;
  return v_n > 0;
end;
$$;

-- قبول/رفض بالمرجع (من البروفيل)
create or replace function public.respond_friend_by_ref(p_device text, p_ref text, p_accept boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_me text;
  v_id uuid;
begin
  select m.p_kind, m.p_ref into v_kind, v_me from public._friend_me(p_device) m;
  select f.id into v_id from public.friendships f
  where f.kind = v_kind and f.requester = p_ref and f.addressee = v_me and f.status = 'pending'
  limit 1;
  if v_id is null then return false; end if;
  update public.friendships
  set status = case when p_accept then 'accepted' else 'declined' end, updated_at = now()
  where id = v_id;
  return true;
end;
$$;

-- حظر (بحال فيسبوك): كيمسح الصداقة والطلبات
create or replace function public.block_friend(p_device text, p_ref text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_me text;
begin
  select m.p_kind, m.p_ref into v_kind, v_me from public._friend_me(p_device) m;
  if p_ref is null or p_ref = '' or p_ref = v_me then return false; end if;
  delete from public.friendships f
  where f.kind = v_kind
    and ((f.requester = v_me and f.addressee = p_ref) or (f.requester = p_ref and f.addressee = v_me));
  insert into public.friendships (kind, requester, addressee, status)
  values (v_kind, v_me, p_ref, 'blocked');
  return true;
end;
$$;

-- إلغاء الحظر
create or replace function public.unblock_friend(p_device text, p_ref text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_me text;
  v_n int;
begin
  select m.p_kind, m.p_ref into v_kind, v_me from public._friend_me(p_device) m;
  delete from public.friendships f
  where f.kind = v_kind and f.requester = v_me and f.addressee = p_ref and f.status = 'blocked';
  get diagnostics v_n = row_count;
  return v_n > 0;
end;
$$;

-- حذف صديق
create or replace function public.remove_friend(p_device text, p_ref text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_me text;
  v_n int;
begin
  select m.p_kind, m.p_ref into v_kind, v_me from public._friend_me(p_device) m;
  delete from public.friendships f
  where f.kind = v_kind and f.status = 'accepted'
    and ((f.requester = v_me and f.addressee = p_ref) or (f.requester = p_ref and f.addressee = v_me));
  get diagnostics v_n = row_count;
  return v_n > 0;
end;
$$;

-- إرسال رسالة (غير بين الأصدقاء)
create or replace function public.send_message(p_device text, p_to text, p_body text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_me text;
  v_id uuid;
  v_body text;
begin
  select m.p_kind, m.p_ref into v_kind, v_me from public._friend_me(p_device) m;
  v_body := left(trim(coalesce(p_body, '')), 1000);
  if length(v_body) < 1 then raise exception 'message empty'; end if;
  if not exists (
    select 1 from public.friendships f
    where f.kind = v_kind and f.status = 'accepted'
      and ((f.requester = v_me and f.addressee = p_to) or (f.requester = p_to and f.addressee = v_me))
  ) then raise exception 'not friends'; end if;
  insert into public.messages (kind, sender, recipient, body)
  values (v_kind, v_me, p_to, v_body)
  returning id into v_id;
  return v_id;
end;
$$;

-- رسائل المحادثة (وكيعلم الواردة كمقروءة)
create or replace function public.friend_messages(p_device text, p_with text, p_limit integer default 100)
returns table(id uuid, sender text, body text, created_at timestamptz, mine boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_me text;
  v_limit int;
begin
  select m.p_kind, m.p_ref into v_kind, v_me from public._friend_me(p_device) m;
  if not exists (
    select 1 from public.friendships f
    where f.kind = v_kind and f.status = 'accepted'
      and ((f.requester = v_me and f.addressee = p_with) or (f.requester = p_with and f.addressee = v_me))
  ) then raise exception 'not friends'; end if;
  update public.messages set read_at = now()
  where kind = v_kind and sender = p_with and recipient = v_me and read_at is null;
  v_limit := least(greatest(coalesce(p_limit, 100), 1), 200);
  return query
  select m.id, m.sender, m.body, m.created_at, (m.sender = v_me)
  from public.messages m
  where m.kind = v_kind
    and ((m.sender = v_me and m.recipient = p_with) or (m.sender = p_with and m.recipient = v_me))
  order by m.created_at desc
  limit v_limit;
end;
$$;

grant execute on function public.friend_register(text, text, text) to anon;
grant execute on function public.send_friend_request(text, text) to anon;
grant execute on function public.send_friend_request_artisan(text, text) to anon;
grant execute on function public.respond_friend_request(text, uuid, boolean) to anon;
grant execute on function public.my_friends(text) to anon;
grant execute on function public.my_friend_requests(text) to anon;
grant execute on function public.send_message(text, text, text) to anon;
grant execute on function public.friend_messages(text, text, integer) to anon;
grant execute on function public.friend_state(text, text) to anon;
grant execute on function public.cancel_friend_request(text, text) to anon;
grant execute on function public.respond_friend_by_ref(text, text, boolean) to anon;
grant execute on function public.block_friend(text, text) to anon;
grant execute on function public.unblock_friend(text, text) to anon;
grant execute on function public.remove_friend(text, text) to anon;

-- ============================================================================
-- تم! من بعد:
-- 1. Project Settings → API: خد URL و anon public key و service_role key.
-- 2. حطهم فإعدادات لوحة التحكم (الحاسوب).
-- 3. الـ anon key كيتضمن فالتطبيق وقت البناء.
-- ============================================================================
