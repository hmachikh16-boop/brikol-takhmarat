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

-- ما كاينش جوج حسابات بنفس رقم الهاتف
do $$
begin
  create unique index if not exists artisans_phone_unique
    on public.artisans (phone) where phone <> '';
exception when others then
  raise notice 'كاينين حرفيين بنفس رقم الهاتف - صلحهم وعاود شغل هاد الجزء';
end $$;

do $$
begin
  create unique index if not exists applications_phone_unique
    on public.applications (phone) where phone <> '' and status <> 'rejected';
exception when others then
  raise notice 'كاينين طلبات بنفس رقم الهاتف - حيد التكرار وعاود شغل هاد الجزء';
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
  -- غير الصور اللي فالتطبيق (من المجموعة ولا صورة مرفوعة)
  if p_avatar !~ '^assets/avatars/av-[0-9]{2}\.jpg$' and p_avatar !~ '^https://' then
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

-- رفع صور البروفيل من الهاتف
drop policy if exists "public upload avatar images" on storage.objects;
create policy "public upload avatar images" on storage.objects
  for insert to anon with check (bucket_id = 'works' and name like 'avatars/%');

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

-- الحضور: آخر مرة كان فيها الواحد متصل (باش نبانو «متصل دابا»)
create table if not exists public.presence (
  kind      text not null,
  ref       text not null,
  last_seen timestamptz not null default now(),
  primary key (kind, ref)
);

alter table public.presence enable row level security;
grant all on public.presence to service_role;

create or replace function public.friend_heartbeat(p_device text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_me text;
begin
  select m.p_kind, m.p_ref into v_kind, v_me from public._friend_me(p_device) m;
  insert into public.presence (kind, ref, last_seen)
  values (v_kind, v_me, now())
  on conflict (kind, ref) do update set last_seen = now();
end;
$$;

create or replace function public.friend_online(p_ref text)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.presence pr
    where pr.ref = p_ref and pr.last_seen > now() - interval '3 minutes'
  );
$$;

-- تسجيل الهوية: كود صداقة + الاسم والصورة
drop function if exists public.friend_register(text, text, text);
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
drop function if exists public.my_friends(text);
create or replace function public.my_friends(p_device text)
returns table(friend_ref text, kind text, name text, avatar text, specialty text, unread integer, last_message text, last_at timestamptz, online boolean)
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
    (select m.created_at from public.messages m where m.kind = v_kind and ((m.sender = v_me and m.recipient = fr.other) or (m.sender = fr.other and m.recipient = v_me)) order by m.created_at desc limit 1),
    exists (select 1 from public.presence pr where pr.ref = fr.other and pr.last_seen > now() - interval '3 minutes')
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
  v_cnt int;
begin
  select m.p_kind, m.p_ref into v_kind, v_me from public._friend_me(p_device) m;
  v_body := left(trim(coalesce(p_body, '')), 1000);
  if length(v_body) < 1 then raise exception 'message empty'; end if;
  if not exists (
    select 1 from public.friendships f
    where f.kind = v_kind and f.status = 'accepted'
      and ((f.requester = v_me and f.addressee = p_to) or (f.requester = p_to and f.addressee = v_me))
  ) then raise exception 'not friends'; end if;
  select count(*) into v_cnt from public.messages m
  where m.sender = v_me and m.created_at > now() - interval '1 day';
  if v_cnt >= 200 then raise exception 'daily limit'; end if;
  insert into public.messages (kind, sender, recipient, body)
  values (v_kind, v_me, p_to, v_body)
  returning id into v_id;
  return v_id;
end;
$$;

-- رسائل المحادثة (وكيعلم الواردة كمقروءة)
drop function if exists public.friend_messages(text, text, integer);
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
  update public.messages m set read_at = now()
  where m.kind = v_kind and m.sender = p_with and m.recipient = v_me and m.read_at is null;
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
grant execute on function public.friend_heartbeat(text) to anon;
grant execute on function public.friend_online(text) to anon;

-- ============================================================================
-- الأخبار (بحال فيسبوك): منشورات الحرفيين + إعجاب + تعليقات + مشاهدات + متابعة
-- ============================================================================
create table if not exists public.posts (
  id         uuid primary key default gen_random_uuid(),
  artisan_id text not null,
  body       text not null default '',
  image_url  text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.post_likes (
  post_id    uuid not null references public.posts(id) on delete cascade,
  viewer_ref text not null,
  created_at timestamptz not null default now(),
  primary key (post_id, viewer_ref)
);

create table if not exists public.post_comments (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references public.posts(id) on delete cascade,
  viewer_ref text not null default '',
  user_name  text not null default '',
  body       text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.post_views (
  post_id    uuid not null references public.posts(id) on delete cascade,
  viewer_ref text not null,
  created_at timestamptz not null default now(),
  primary key (post_id, viewer_ref)
);

create table if not exists public.follows (
  follower_ref  text not null,
  follower_kind text not null default 'user',
  artisan_id    text not null,
  created_at    timestamptz not null default now(),
  primary key (follower_ref, artisan_id)
);

create table if not exists public.notifications (
  id            uuid primary key default gen_random_uuid(),
  recipient_ref text not null,
  kind          text not null,
  actor_ref     text not null default '',
  actor_name    text not null default '',
  body          text not null default '',
  post_id       uuid,
  created_at    timestamptz not null default now(),
  read_at       timestamptz
);

create index if not exists posts_created_idx on public.posts (created_at desc);
create index if not exists notifications_recipient_idx on public.notifications (recipient_ref, created_at desc);

alter table public.posts enable row level security;
alter table public.post_likes enable row level security;
alter table public.post_comments enable row level security;
alter table public.post_views enable row level security;
alter table public.follows enable row level security;
alter table public.notifications enable row level security;

grant all on public.posts to service_role;
grant all on public.post_likes to service_role;
grant all on public.post_comments to service_role;
grant all on public.post_views to service_role;
grant all on public.follows to service_role;
grant all on public.notifications to service_role;

-- اسم اللي دار الحركة (لعرضو فالإشعارات)
create or replace function public._actor_name(p_kind text, p_ref text)
returns text
language sql
security definer
set search_path = public
as $$
  select coalesce(
    (select nullif(a.name, '') from public.artisans a where p_kind = 'artisan' and a.id = p_ref),
    (select nullif(u.name, '') from public.app_users u where p_kind = 'user' and u.device_id = p_ref),
    'مستخدم'
  );
$$;
revoke execute on function public._actor_name(text, text) from public;

-- إشعار المتابعين بجديد الحرفي (منشور / منتج)
create or replace function public._notify_followers(p_artisan text, p_kind text, p_body text, p_post uuid default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  select coalesce(nullif(a.name, ''), 'حرفي') into v_name from public.artisans a where a.id = p_artisan;
  insert into public.notifications (recipient_ref, kind, actor_ref, actor_name, body, post_id)
  select fo.follower_ref, p_kind, p_artisan, v_name, left(coalesce(p_body, ''), 80), p_post
  from public.follows fo
  where fo.artisan_id = p_artisan;
end;
$$;
revoke execute on function public._notify_followers(text, text, text, uuid) from public;
grant execute on function public._notify_followers(text, text, text, uuid) to service_role;

-- نشر منشور (الحرفيين فقط)
create or replace function public.post_create(p_device text, p_body text, p_image text)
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
  v_img text;
begin
  select m.p_kind, m.p_ref into v_kind, v_me from public._friend_me(p_device) m;
  if v_kind <> 'artisan' then raise exception 'artisans only'; end if;
  v_body := left(trim(coalesce(p_body, '')), 1000);
  v_img := left(coalesce(p_image, ''), 500);
  if length(v_body) < 1 and length(v_img) < 1 then raise exception 'empty post'; end if;
  if v_img <> '' and v_img !~ '^https://' then raise exception 'bad image'; end if;
  insert into public.posts (artisan_id, body, image_url)
  values (v_me, v_body, v_img)
  returning id into v_id;
  return v_id;
end;
$$;

-- الفيد
create or replace function public.feed_list(p_device text, p_limit integer default 20, p_before timestamptz default null)
returns table(id uuid, artisan_id text, name text, specialty text, avatar text, body text, image_url text, created_at timestamptz, likes integer, comments integer, views integer, liked boolean, following boolean, followers integer)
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
  v_limit := least(greatest(coalesce(p_limit, 20), 1), 50);
  return query
  select p.id, p.artisan_id, ar.name, ar.specialty, ar.avatar, p.body, p.image_url, p.created_at,
    (select count(*)::int from public.post_likes l where l.post_id = p.id),
    (select count(*)::int from public.post_comments c where c.post_id = p.id),
    (select count(*)::int from public.post_views v where v.post_id = p.id),
    exists (select 1 from public.post_likes l where l.post_id = p.id and l.viewer_ref = v_me),
    exists (select 1 from public.follows fo where fo.artisan_id = p.artisan_id and fo.follower_ref = v_me),
    (select count(*)::int from public.follows fo where fo.artisan_id = p.artisan_id)
  from public.posts p
  join public.artisans ar on ar.id = p.artisan_id
  where p_before is null or p.created_at < p_before
  order by p.created_at desc
  limit v_limit;
end;
$$;

-- المشاهدات (مرة وحدة لكل واحد)
create or replace function public.post_views_mark(p_device text, p_ids uuid[])
returns table(post_id uuid, cnt integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_me text;
begin
  select m.p_kind, m.p_ref into v_kind, v_me from public._friend_me(p_device) m;
  insert into public.post_views (post_id, viewer_ref)
  select x.id, v_me from unnest(p_ids) as x(id)
  on conflict do nothing;
  return query
  select x.id, (select count(*)::int from public.post_views v where v.post_id = x.id)
  from unnest(p_ids) as x(id);
end;
$$;

-- إعجاب (toggle)
create or replace function public.post_like(p_device text, p_post uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_me text;
  v_n int;
  v_owner text;
begin
  select m.p_kind, m.p_ref into v_kind, v_me from public._friend_me(p_device) m;
  if exists (select 1 from public.post_likes l where l.post_id = p_post and l.viewer_ref = v_me) then
    delete from public.post_likes where post_id = p_post and viewer_ref = v_me;
  else
    insert into public.post_likes (post_id, viewer_ref) values (p_post, v_me) on conflict do nothing;
    select p.artisan_id into v_owner from public.posts p where p.id = p_post;
    if v_owner is not null and v_owner <> v_me then
      insert into public.notifications (recipient_ref, kind, actor_ref, actor_name, post_id)
      values (v_owner, 'like', v_me, public._actor_name(v_kind, v_me), p_post);
    end if;
  end if;
  select count(*)::int into v_n from public.post_likes where post_id = p_post;
  return v_n;
end;
$$;

-- تعليق
create or replace function public.post_comment(p_device text, p_post uuid, p_body text)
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
  v_owner text;
  v_cnt int;
begin
  select m.p_kind, m.p_ref into v_kind, v_me from public._friend_me(p_device) m;
  v_body := left(trim(coalesce(p_body, '')), 600);
  if length(v_body) < 1 then raise exception 'empty comment'; end if;
  select count(*) into v_cnt from public.post_comments c
  where c.viewer_ref = v_me and c.created_at > now() - interval '1 day';
  if v_cnt >= 100 then raise exception 'daily limit'; end if;
  insert into public.post_comments (post_id, viewer_ref, user_name, body)
  values (p_post, v_me, public._actor_name(v_kind, v_me), v_body)
  returning id into v_id;
  select p.artisan_id into v_owner from public.posts p where p.id = p_post;
  if v_owner is not null and v_owner <> v_me then
    insert into public.notifications (recipient_ref, kind, actor_ref, actor_name, body, post_id)
    values (v_owner, 'comment', v_me, public._actor_name(v_kind, v_me), left(v_body, 80), p_post);
  end if;
  return v_id;
end;
$$;

-- تعليقات منشور
create or replace function public.post_comments_list(p_post uuid)
returns table(id uuid, user_name text, body text, created_at timestamptz)
language sql
security definer
set search_path = public
as $$
  select c.id, c.user_name, c.body, c.created_at
  from public.post_comments c
  where c.post_id = p_post
  order by c.created_at asc
  limit 200;
$$;

-- متابعة حرفي (toggle)
create or replace function public.follow_toggle(p_device text, p_artisan text)
returns table(following boolean, followers integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_me text;
  v_on boolean;
  v_n int;
begin
  select m.p_kind, m.p_ref into v_kind, v_me from public._friend_me(p_device) m;
  if p_artisan is null or p_artisan = '' or p_artisan = v_me then
    return query select false, (select count(*)::int from public.follows fo where fo.artisan_id = p_artisan);
    return;
  end if;
  if exists (select 1 from public.follows fo where fo.follower_ref = v_me and fo.artisan_id = p_artisan) then
    delete from public.follows where follower_ref = v_me and artisan_id = p_artisan;
    v_on := false;
  else
    insert into public.follows (follower_ref, follower_kind, artisan_id)
    values (v_me, v_kind, p_artisan)
    on conflict do nothing;
    v_on := true;
    insert into public.notifications (recipient_ref, kind, actor_ref, actor_name)
    values (p_artisan, 'follow', v_me, public._actor_name(v_kind, v_me));
  end if;
  select count(*)::int into v_n from public.follows fo where fo.artisan_id = p_artisan;
  return query select v_on, v_n;
end;
$$;

-- إشعاراتي
create or replace function public.my_notifications(p_device text)
returns table(id uuid, kind text, actor_name text, body text, post_id uuid, created_at timestamptz, seen boolean)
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
  select n.id, n.kind, n.actor_name, n.body, n.post_id, n.created_at, (n.read_at is not null)
  from public.notifications n
  where n.recipient_ref = v_me
  order by n.created_at desc
  limit 30;
end;
$$;

create or replace function public.notifications_mark_read(p_device text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_me text;
begin
  select m.p_kind, m.p_ref into v_kind, v_me from public._friend_me(p_device) m;
  update public.notifications
  set read_at = now()
  where recipient_ref = v_me and read_at is null;
end;
$$;

grant execute on function public.post_create(text, text, text) to anon;
grant execute on function public.feed_list(text, integer, timestamptz) to anon;
grant execute on function public.post_views_mark(text, uuid[]) to anon;
grant execute on function public.post_like(text, uuid) to anon;
grant execute on function public.post_comment(text, uuid, text) to anon;
grant execute on function public.post_comments_list(uuid) to anon;
grant execute on function public.follow_toggle(text, text) to anon;
grant execute on function public.my_notifications(text) to anon;
grant execute on function public.notifications_mark_read(text) to anon;

-- التطبيق كيقدر يرفع صور المنشورات غير تحت مجلد posts/
drop policy if exists "public upload post images" on storage.objects;
create policy "public upload post images" on storage.objects
  for insert to anon with check (bucket_id = 'works' and name like 'posts/%');

-- ============================================================================
-- الأخبار v2: صور متعددة + سعر + رابط الخدمة + تفاعلات + ترتيب/بحث + تبليغ
-- ============================================================================
alter table public.posts add column if not exists images text not null default '[]';
alter table public.posts add column if not exists price text not null default '';
alter table public.posts add column if not exists service_link text not null default '';
alter table public.post_likes add column if not exists reaction text not null default 'like';

create table if not exists public.post_reports (
  id           uuid primary key default gen_random_uuid(),
  post_id      uuid not null references public.posts(id) on delete cascade,
  reporter_ref text not null default '',
  reason       text not null default '',
  created_at   timestamptz not null default now()
);
alter table public.post_reports enable row level security;
grant all on public.post_reports to service_role;

-- نشر منشور (حتى 3 صور + سعر + رابط خدمة + حد يومي)
drop function if exists public.post_create(text, text, text);
create or replace function public.post_create(p_device text, p_body text, p_image text, p_images text[], p_price text, p_service text)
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
  v_cover text := '';
  v_images text := '[]';
  v_one text;
  v_count int;
begin
  select m.p_kind, m.p_ref into v_kind, v_me from public._friend_me(p_device) m;
  if v_kind <> 'artisan' then raise exception 'artisans only'; end if;

  select count(*) into v_count from public.posts p where p.artisan_id = v_me and p.created_at > now() - interval '1 day';
  if v_count >= 10 then raise exception 'daily limit'; end if;

  v_body := left(trim(coalesce(p_body, '')), 1000);

  if p_images is not null and coalesce(array_length(p_images, 1), 0) > 0 then
    if array_length(p_images, 1) > 3 then raise exception 'too many images'; end if;
    foreach v_one in array p_images loop
      if v_one !~ '^https://' then raise exception 'bad image'; end if;
    end loop;
    v_images := array_to_json(p_images)::text;
    v_cover := p_images[1];
  else
    v_cover := left(coalesce(p_image, ''), 500);
    if v_cover <> '' and v_cover !~ '^https://' then raise exception 'bad image'; end if;
    if v_cover <> '' then v_images := array_to_json(array[v_cover])::text; end if;
  end if;

  if length(v_body) < 1 and v_cover = '' then raise exception 'empty post'; end if;

  insert into public.posts (artisan_id, body, image_url, images, price, service_link)
  values (v_me, v_body, v_cover, v_images, left(coalesce(p_price, ''), 40), left(coalesce(p_service, ''), 500))
  returning id into v_id;
  -- إشعار المتابعين بالمنشور الجديد
  perform public._notify_followers(v_me, 'post', v_body, v_id);
  return v_id;
end;
$$;

-- الفيد (مع الترتيب والبحث والمتابعين)
drop function if exists public.feed_list(text, integer, timestamptz, text, text, boolean);
drop function if exists public.feed_list(text, integer, timestamptz);
create or replace function public.feed_list(p_device text, p_limit integer default 10, p_before timestamptz default null, p_sort text default 'new', p_q text default '', p_following boolean default false)
returns table(id uuid, artisan_id text, name text, specialty text, avatar text, body text, image_url text, images text, price text, service_link text, created_at timestamptz, likes integer, comments integer, views integer, liked boolean, my_reaction text, following boolean, followers integer)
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
  v_limit := least(greatest(coalesce(p_limit, 10), 1), 30);
  return query
  select p.id, p.artisan_id, ar.name, ar.specialty, ar.avatar, p.body, p.image_url, p.images, p.price, p.service_link, p.created_at,
    (select count(*)::int from public.post_likes l where l.post_id = p.id),
    (select count(*)::int from public.post_comments c where c.post_id = p.id),
    (select count(*)::int from public.post_views v where v.post_id = p.id),
    exists (select 1 from public.post_likes l where l.post_id = p.id and l.viewer_ref = v_me),
    (select l.reaction from public.post_likes l where l.post_id = p.id and l.viewer_ref = v_me limit 1),
    exists (select 1 from public.follows fo where fo.artisan_id = p.artisan_id and fo.follower_ref = v_me),
    (select count(*)::int from public.follows fo where fo.artisan_id = p.artisan_id)
  from public.posts p
  join public.artisans ar on ar.id = p.artisan_id
  where (p_before is null or p.created_at < p_before)
    and (p_q is null or p_q = '' or p.body ilike '%' || p_q || '%' or ar.name ilike '%' || p_q || '%' or ar.specialty ilike '%' || p_q || '%')
    and (not coalesce(p_following, false) or exists (select 1 from public.follows fo where fo.artisan_id = p.artisan_id and fo.follower_ref = v_me))
  order by
    case when p_sort = 'top'
      then (select count(*) from public.post_likes l where l.post_id = p.id) + (select count(*) from public.post_comments c where c.post_id = p.id)
    end desc nulls last,
    p.created_at desc
  limit v_limit;
end;
$$;

-- إعجاب / تفاعل (toggle)
drop function if exists public.post_like(text, uuid);
create or replace function public.post_like(p_device text, p_post uuid, p_reaction text default 'like')
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_me text;
  v_n int;
  v_owner text;
  v_old text;
  v_react text;
begin
  select m.p_kind, m.p_ref into v_kind, v_me from public._friend_me(p_device) m;
  v_react := case when p_reaction in ('like', 'love', 'fire') then p_reaction else 'like' end;
  select l.reaction into v_old from public.post_likes l where l.post_id = p_post and l.viewer_ref = v_me;
  if v_old is not null and v_old = v_react then
    delete from public.post_likes where post_id = p_post and viewer_ref = v_me;
  else
    insert into public.post_likes (post_id, viewer_ref, reaction)
    values (p_post, v_me, v_react)
    on conflict (post_id, viewer_ref) do update set reaction = excluded.reaction;
    if v_old is null then
      select p.artisan_id into v_owner from public.posts p where p.id = p_post;
      if v_owner is not null and v_owner <> v_me then
        insert into public.notifications (recipient_ref, kind, actor_ref, actor_name, post_id)
        values (v_owner, 'like', v_me, public._actor_name(v_kind, v_me), p_post);
      end if;
    end if;
  end if;
  select count(*)::int into v_n from public.post_likes where post_id = p_post;
  return v_n;
end;
$$;

-- تبليغ على منشور
create or replace function public.post_report(p_device text, p_post uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_me text;
begin
  select m.p_kind, m.p_ref into v_kind, v_me from public._friend_me(p_device) m;
  insert into public.post_reports (post_id, reporter_ref, reason)
  values (p_post, v_me, left(coalesce(p_reason, ''), 200));
end;
$$;

grant execute on function public.post_create(text, text, text, text[], text, text) to anon;
grant execute on function public.feed_list(text, integer, timestamptz, text, text, boolean) to anon;
grant execute on function public.post_like(text, uuid, text) to anon;
grant execute on function public.post_report(text, uuid, text) to anon;

-- حذف المنشور ديالي
create or replace function public.post_delete(p_device text, p_post uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_me text;
  v_owner text;
begin
  select m.p_kind, m.p_ref into v_kind, v_me from public._friend_me(p_device) m;
  select p.artisan_id into v_owner from public.posts p where p.id = p_post;
  if v_owner is null or v_owner <> v_me then return false; end if;
  delete from public.posts where id = p_post;
  return true;
end;
$$;

grant execute on function public.post_delete(text, uuid) to anon;

-- إحصائيات بروفيل الحرفي (متابعين / منشورات / إعجابات / مشاهدات)
create or replace function public.artisan_stats(p_device text, p_artisan text)
returns table(followers integer, posts integer, likes integer, views integer, following boolean)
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
  select
    (select count(*)::int from public.follows f where f.artisan_id = p_artisan),
    (select count(*)::int from public.posts p where p.artisan_id = p_artisan),
    (select count(*)::int from public.post_likes l join public.posts p on p.id = l.post_id where p.artisan_id = p_artisan),
    (select count(*)::int from public.post_views v join public.posts p on p.id = v.post_id where p.artisan_id = p_artisan),
    exists (select 1 from public.follows f where f.artisan_id = p_artisan and f.follower_ref = v_me);
end;
$$;

grant execute on function public.artisan_stats(text, text) to anon;

-- ============================================================================
-- اقتراحات الأصدقاء حسب البلاصة (نفس البلدية / الدائرة / الولاية)
-- ============================================================================
alter table public.app_users add column if not exists city text not null default '';

-- friend_register كيرجع حتى المدينة
drop function if exists public.friend_register(text, text, text);
create or replace function public.friend_register(p_device text, p_name text, p_avatar text)
returns table(code text, kind text, city text)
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
  return query select v_code, v_kind, (select u.city from public.app_users u where u.device_id = p_device);
end;
$$;

-- تحديد بلاصة المستخدم
create or replace function public.set_my_place(p_device text, p_city text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.app_users
  set city = left(coalesce(p_city, ''), 80), updated_at = now()
  where device_id = p_device;
end;
$$;

-- طلب صداقة بمرجع (من الاقتراحات)
create or replace function public.send_friend_request_ref(p_device text, p_ref text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_me text;
  v_tkind text;
  v_target text;
begin
  select m.p_kind, m.p_ref into v_kind, v_me from public._friend_me(p_device) m;
  if p_ref is null or p_ref = '' or p_ref = v_me then return 'self'; end if;
  if exists (select 1 from public.artisans a where a.id = p_ref) then
    v_tkind := 'artisan';
    v_target := p_ref;
  else
    select 'user', u.device_id into v_tkind, v_target from public.app_users u where u.device_id = p_ref;
  end if;
  if v_target is null then return 'not_found'; end if;
  if v_tkind is distinct from v_kind then return 'mixed'; end if;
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

-- اقتراحات: نفس البلدية قبل، من بعد نفس الدائرة، من بعد نفس الولاية
create or replace function public.friend_suggestions(
  p_device text,
  p_commune text default '',
  p_daira text[] default '{}',
  p_wilaya text[] default '{}'
)
returns table(ref text, kind text, name text, avatar text, specialty text, city text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_me text;
  v_wilaya text[] := coalesce(p_wilaya, '{}');
begin
  select m.p_kind, m.p_ref into v_kind, v_me from public._friend_me(p_device) m;
  if coalesce(array_length(v_wilaya, 1), 0) = 0 then
    return;
  end if;
  return query
  with cand as (
    select a.id as cref, 'artisan'::text as ckind, a.name as cname, a.avatar as cavatar, a.specialty as cspecialty, a.city as ccity
    from public.artisans a
    where v_kind = 'artisan' and a.city = any(v_wilaya) and a.status <> 'hidden'
    union all
    select u.device_id, 'user', u.name, u.avatar, '', u.city
    from public.app_users u
    where v_kind = 'user' and u.city = any(v_wilaya)
  )
  select c.cref, c.ckind, c.cname, c.cavatar, c.cspecialty, c.ccity
  from cand c
  where c.cref <> v_me
    and not exists (
      select 1 from public.friendships f
      where f.kind = v_kind
        and ((f.requester = v_me and f.addressee = c.cref) or (f.requester = c.cref and f.addressee = v_me))
        and f.status in ('pending', 'accepted', 'blocked')
    )
  order by
    case
      when c.ccity = p_commune then 1
      when c.ccity = any(coalesce(p_daira, '{}')) then 2
      else 3
    end,
    random()
  limit 30;
end;
$$;

grant execute on function public.set_my_place(text, text) to anon;
grant execute on function public.send_friend_request_ref(text, text) to anon;
grant execute on function public.friend_suggestions(text, text, text[], text[]) to anon;
grant execute on function public.friend_register(text, text, text) to anon;

-- ============================================================================
-- الدردشة v2: صور + مشاركة المنشورات
-- ============================================================================
alter table public.messages add column if not exists type text not null default 'text';
alter table public.messages add column if not exists image_url text not null default '';
alter table public.messages add column if not exists post_id uuid;

drop policy if exists "public upload chat images" on storage.objects;
create policy "public upload chat images" on storage.objects
  for insert to anon with check (bucket_id = 'works' and name like 'chat/%');

drop function if exists public.send_message(text, text, text);
create or replace function public.send_message(p_device text, p_to text, p_body text, p_type text default 'text', p_image text default '', p_post uuid default null)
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
  v_type text;
  v_img text;
  v_cnt int;
begin
  select m.p_kind, m.p_ref into v_kind, v_me from public._friend_me(p_device) m;
  v_body := left(trim(coalesce(p_body, '')), 1000);
  v_type := case when p_type in ('text', 'image', 'post') then p_type else 'text' end;
  v_img := left(coalesce(p_image, ''), 500);
  if v_type = 'image' then
    if v_img = '' then raise exception 'image required'; end if;
    if v_img !~ '^https://' then raise exception 'bad image'; end if;
  elsif v_type = 'post' then
    if p_post is null then raise exception 'post required'; end if;
  elsif length(v_body) < 1 then
    raise exception 'message empty';
  end if;
  if not exists (
    select 1 from public.friendships f
    where f.kind = v_kind and f.status = 'accepted'
      and ((f.requester = v_me and f.addressee = p_to) or (f.requester = p_to and f.addressee = v_me))
  ) then raise exception 'not friends'; end if;
  select count(*) into v_cnt from public.messages m
  where m.sender = v_me and m.created_at > now() - interval '1 day';
  if v_cnt >= 200 then raise exception 'daily limit'; end if;
  insert into public.messages (kind, sender, recipient, body, type, image_url, post_id)
  values (v_kind, v_me, p_to, v_body, v_type, v_img, p_post)
  returning id into v_id;
  return v_id;
end;
$$;

drop function if exists public.friend_messages(text, text, integer);
create or replace function public.friend_messages(p_device text, p_with text, p_limit integer default 100)
returns table(id uuid, sender text, body text, created_at timestamptz, mine boolean, type text, image_url text, post_id uuid, post_body text, post_image text, post_author text)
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
  update public.messages m set read_at = now()
  where m.kind = v_kind and m.sender = p_with and m.recipient = v_me and m.read_at is null;
  v_limit := least(greatest(coalesce(p_limit, 100), 1), 200);
  return query
  select m.id, m.sender, m.body, m.created_at, (m.sender = v_me), m.type, m.image_url, m.post_id,
    coalesce(pst.body, ''), coalesce(pst.image_url, ''), coalesce(ar.name, '')
  from public.messages m
  left join public.posts pst on pst.id = m.post_id
  left join public.artisans ar on ar.id = pst.artisan_id
  where m.kind = v_kind
    and ((m.sender = v_me and m.recipient = p_with) or (m.sender = p_with and m.recipient = v_me))
  order by m.created_at desc
  limit v_limit;
end;
$$;

grant execute on function public.send_message(text, text, text, text, text, uuid) to anon;
grant execute on function public.friend_messages(text, text, integer) to anon;

-- حذف الرسالة من طرف صاحبها
create or replace function public.delete_message(p_device text, p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_me text;
  v_sender text;
begin
  select m.p_kind, m.p_ref into v_kind, v_me from public._friend_me(p_device) m;
  select msg.sender into v_sender from public.messages msg where msg.id = p_id;
  if v_sender is null or v_sender <> v_me then return false; end if;
  delete from public.messages where id = p_id;
  return true;
end;
$$;

grant execute on function public.delete_message(text, uuid) to anon;

-- ============================================================================
-- الدردشة v3: المشاهدة + تفاعلات الرسائل + شارات
-- ============================================================================
alter table public.friendships add column if not exists seen_at timestamptz;

create table if not exists public.message_reactions (
  message_id  uuid not null references public.messages(id) on delete cascade,
  reactor_ref text not null,
  reaction    text not null default 'like',
  created_at  timestamptz not null default now(),
  primary key (message_id, reactor_ref)
);
alter table public.message_reactions enable row level security;
grant all on public.message_reactions to service_role;

-- كل الرسائل الواردة ليّا كمقروءة (ملي نحل زر الرسائل)
create or replace function public.mark_messages_read(p_device text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_me text;
begin
  select m.p_kind, m.p_ref into v_kind, v_me from public._friend_me(p_device) m;
  update public.messages msg set read_at = now()
  where msg.kind = v_kind and msg.recipient = v_me and msg.read_at is null;
end;
$$;

-- طلبات الصداقة: شفناهم
create or replace function public.mark_friend_requests_seen(p_device text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_me text;
begin
  select m.p_kind, m.p_ref into v_kind, v_me from public._friend_me(p_device) m;
  update public.friendships f set seen_at = now()
  where f.addressee = v_me and f.kind = v_kind and f.status = 'pending' and f.seen_at is null;
end;
$$;

create or replace function public.friend_request_badge(p_device text)
returns integer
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
  select count(*)::int into v_n from public.friendships f
  where f.addressee = v_me and f.kind = v_kind and f.status = 'pending' and f.seen_at is null;
  return v_n;
end;
$$;

-- تفاعل مع رسالة (بحال ماسنجر)
create or replace function public.react_message(p_device text, p_id uuid, p_reaction text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_me text;
  v_old text;
  v_react text;
  v_n int;
  v_ok boolean;
begin
  select m.p_kind, m.p_ref into v_kind, v_me from public._friend_me(p_device) m;
  select exists (
    select 1 from public.messages msg where msg.id = p_id and (msg.sender = v_me or msg.recipient = v_me)
  ) into v_ok;
  if not v_ok then return 0; end if;
  v_react := case when p_reaction in ('love', 'like', 'haha', 'wow', 'sad') then p_reaction else 'like' end;
  select mr.reaction into v_old from public.message_reactions mr where mr.message_id = p_id and mr.reactor_ref = v_me;
  if v_old is not null and v_old = v_react then
    delete from public.message_reactions where message_id = p_id and reactor_ref = v_me;
  else
    insert into public.message_reactions (message_id, reactor_ref, reaction)
    values (p_id, v_me, v_react)
    on conflict (message_id, reactor_ref) do update set reaction = excluded.reaction;
  end if;
  select count(*)::int into v_n from public.message_reactions where message_id = p_id;
  return v_n;
end;
$$;

drop function if exists public.friend_messages(text, text, integer);
create or replace function public.friend_messages(p_device text, p_with text, p_limit integer default 100)
returns table(id uuid, sender text, body text, created_at timestamptz, mine boolean, type text, image_url text, post_id uuid, post_body text, post_image text, post_author text, read_at timestamptz, reactions text, my_reaction text)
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
  update public.messages m set read_at = now()
  where m.kind = v_kind and m.sender = p_with and m.recipient = v_me and m.read_at is null;
  v_limit := least(greatest(coalesce(p_limit, 100), 1), 200);
  return query
  select m.id, m.sender, m.body, m.created_at, (m.sender = v_me), m.type, m.image_url, m.post_id,
    coalesce(pst.body, ''), coalesce(pst.image_url, ''), coalesce(ar.name, ''),
    m.read_at,
    (select string_agg(t.r || ':' || t.c, ',') from (select mr.reaction as r, count(*) as c from public.message_reactions mr where mr.message_id = m.id group by mr.reaction) t),
    (select mr.reaction from public.message_reactions mr where mr.message_id = m.id and mr.reactor_ref = v_me limit 1)
  from public.messages m
  left join public.posts pst on pst.id = m.post_id
  left join public.artisans ar on ar.id = pst.artisan_id
  where m.kind = v_kind
    and ((m.sender = v_me and m.recipient = p_with) or (m.sender = p_with and m.recipient = v_me))
  order by m.created_at desc
  limit v_limit;
end;
$$;

grant execute on function public.mark_messages_read(text) to anon;
grant execute on function public.mark_friend_requests_seen(text) to anon;
grant execute on function public.friend_request_badge(text) to anon;
grant execute on function public.react_message(text, uuid, text) to anon;
grant execute on function public.friend_messages(text, text, integer) to anon;

-- ============================================================================
-- الأخبار v3: ملخص التفاعلات
-- ============================================================================
drop function if exists public.feed_list(text, integer, timestamptz, text, text, boolean);
create or replace function public.feed_list(p_device text, p_limit integer default 10, p_before timestamptz default null, p_sort text default 'new', p_q text default '', p_following boolean default false)
returns table(id uuid, artisan_id text, name text, specialty text, avatar text, body text, image_url text, images text, price text, service_link text, created_at timestamptz, likes integer, comments integer, views integer, liked boolean, my_reaction text, following boolean, followers integer, reactions text)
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
  v_limit := least(greatest(coalesce(p_limit, 10), 1), 30);
  return query
  select p.id, p.artisan_id, ar.name, ar.specialty, ar.avatar, p.body, p.image_url, p.images, p.price, p.service_link, p.created_at,
    (select count(*)::int from public.post_likes l where l.post_id = p.id),
    (select count(*)::int from public.post_comments c where c.post_id = p.id),
    (select count(*)::int from public.post_views v where v.post_id = p.id),
    exists (select 1 from public.post_likes l where l.post_id = p.id and l.viewer_ref = v_me),
    (select l.reaction from public.post_likes l where l.post_id = p.id and l.viewer_ref = v_me limit 1),
    exists (select 1 from public.follows fo where fo.artisan_id = p.artisan_id and fo.follower_ref = v_me),
    (select count(*)::int from public.follows fo where fo.artisan_id = p.artisan_id),
    (select string_agg(t.r || ':' || t.c, ',') from (select l.reaction as r, count(*) as c from public.post_likes l where l.post_id = p.id group by l.reaction) t)
  from public.posts p
  join public.artisans ar on ar.id = p.artisan_id
  where (p_before is null or p.created_at < p_before)
    and (p_q is null or p_q = '' or p.body ilike '%' || p_q || '%' or ar.name ilike '%' || p_q || '%' or ar.specialty ilike '%' || p_q || '%')
    and (not coalesce(p_following, false) or exists (select 1 from public.follows fo where fo.artisan_id = p.artisan_id and fo.follower_ref = v_me))
  order by
    case when p_sort = 'top'
      then (select count(*) from public.post_likes l where l.post_id = p.id) + (select count(*) from public.post_comments c where c.post_id = p.id)
    end desc nulls last,
    p.created_at desc
  limit v_limit;
end;
$$;

grant execute on function public.feed_list(text, integer, timestamptz, text, text, boolean) to anon;

-- ============================================================================
-- حق الحذف: المستخدم كيقدر يمسح داتو
-- ============================================================================
create or replace function public.erase_my_data(p_device text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_me text;
begin
  select m.p_kind, m.p_ref into v_kind, v_me from public._friend_me(p_device) m;
  delete from public.messages where sender = v_me or recipient = v_me;
  delete from public.friendships where requester = v_me or addressee = v_me;
  delete from public.presence where ref = v_me;
  delete from public.post_likes where viewer_ref = v_me;
  delete from public.post_comments where viewer_ref = v_me;
  delete from public.post_views where viewer_ref = v_me;
  delete from public.follows where follower_ref = v_me;
  delete from public.message_reactions where reactor_ref = v_me;
  delete from public.notifications where recipient_ref = v_me;
  delete from public.app_users where device_id = p_device;
end;
$$;

grant execute on function public.erase_my_data(text) to anon;

-- إشعار الحرفي بطلب خدمة جديد
create or replace function public.notify_request(p_device text, p_artisan text, p_body text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_me text;
begin
  select m.p_kind, m.p_ref into v_kind, v_me from public._friend_me(p_device) m;
  if not exists (select 1 from public.artisans a where a.id = p_artisan) then return; end if;
  insert into public.notifications (recipient_ref, kind, actor_ref, actor_name, body)
  values (p_artisan, 'request', v_me, public._actor_name(v_kind, v_me), left(coalesce(p_body, ''), 80));
end;
$$;

grant execute on function public.notify_request(text, text, text) to anon;

-- ============================================================================
-- تم! من بعد:
-- 1. Project Settings → API: خد URL و anon public key و service_role key.
-- 2. حطهم فإعدادات لوحة التحكم (الحاسوب).
-- 3. الـ anon key كيتضمن فالتطبيق وقت البناء.
-- ============================================================================
