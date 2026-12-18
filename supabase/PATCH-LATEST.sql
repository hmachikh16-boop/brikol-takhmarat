-- ============================================================================
-- PATCH الأخير: تفاعلات الرسائل + صور الدردشة + المشاهدة
-- شغّلو فـ Supabase → SQL Editor (المشروع upqrsedqlfibuxvcsqbk)
-- آمن يتشغل أكثر من مرة.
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

grant execute on function public.mark_messages_read(text) to anon;
grant execute on function public.mark_friend_requests_seen(text) to anon;
grant execute on function public.friend_request_badge(text) to anon;
grant execute on function public.react_message(text, uuid, text) to anon;
grant execute on function public.friend_messages(text, text, integer) to anon;
grant execute on function public.delete_message(text, uuid) to anon;
