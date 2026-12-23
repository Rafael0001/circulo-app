-- Pedido de conexao: o convite deixa de criar amizade na hora.
-- O dono do QR aceita ou recusa, e o Push avisa o pedido.

create table if not exists public.connection_requests (
  id uuid primary key default gen_random_uuid(),
  from_user_id uuid not null references public.profiles (id) on delete cascade,
  to_user_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  constraint connection_requests_status_check check (status in ('pending', 'accepted', 'declined')),
  constraint connection_requests_not_self check (from_user_id <> to_user_id)
);

create unique index if not exists connection_requests_pending_pair_idx
  on public.connection_requests (from_user_id, to_user_id)
  where status = 'pending';

create index if not exists connection_requests_to_user_idx
  on public.connection_requests (to_user_id, status, created_at desc);

alter table public.connection_requests enable row level security;

drop policy if exists connection_requests_select on public.connection_requests;
create policy connection_requests_select
  on public.connection_requests
  for select
  to authenticated
  using (from_user_id = (select auth.uid()) or to_user_id = (select auth.uid()));

revoke all on public.connection_requests from anon, authenticated;
grant select on public.connection_requests to authenticated;
grant select, insert, update, delete on public.connection_requests to service_role;

create table if not exists public.connection_request_push_dispatches (
  request_id uuid primary key references public.connection_requests (id) on delete cascade,
  dispatched_at timestamptz not null default now(),
  recipient_count integer not null default 0
);

alter table public.connection_request_push_dispatches enable row level security;
revoke all on public.connection_request_push_dispatches from anon, authenticated;
grant select, insert, update, delete on public.connection_request_push_dispatches to service_role;

create or replace function public.request_invite(invite_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  session_row public.qr_sessions%rowtype;
  friend public.profiles%rowtype;
  existing public.connection_requests%rowtype;
  request_id uuid;
begin
  if me is null then
    raise exception 'not_authenticated';
  end if;

  select * into session_row from public.qr_sessions where token = trim(invite_token);
  if not found then
    raise exception 'invalid_invite';
  end if;
  if session_row.expires_at < now() then
    raise exception 'expired_invite';
  end if;
  if session_row.user_id = me then
    raise exception 'self_invite';
  end if;

  select * into friend from public.profiles where id = session_row.user_id;
  if not found then
    raise exception 'invalid_invite';
  end if;

  if public.is_blocked_pair(me, friend.id) then
    raise exception 'blocked_relationship';
  end if;

  if exists (
    select 1 from public.friendships where user_id = me and friend_id = friend.id
  ) and exists (
    select 1 from public.friendships where user_id = friend.id and friend_id = me
  ) then
    return jsonb_build_object(
      'status', 'already',
      'id', friend.id,
      'name', coalesce(friend.name, 'Amigo'),
      'avatar_url', friend.avatar_url
    );
  end if;

  select * into existing
  from public.connection_requests
  where status = 'pending'
    and (
      (from_user_id = me and to_user_id = friend.id)
      or (from_user_id = friend.id and to_user_id = me)
    )
  order by created_at desc
  limit 1;

  if found then
    return jsonb_build_object(
      'status', 'pending',
      'request_id', existing.id,
      'id', friend.id,
      'name', coalesce(friend.name, 'Amigo'),
      'avatar_url', friend.avatar_url,
      'incoming', existing.to_user_id = me
    );
  end if;

  insert into public.connection_requests (from_user_id, to_user_id, status)
  values (me, friend.id, 'pending')
  returning id into request_id;

  delete from public.qr_sessions where token = session_row.token;

  return jsonb_build_object(
    'status', 'pending',
    'request_id', request_id,
    'id', friend.id,
    'name', coalesce(friend.name, 'Amigo'),
    'avatar_url', friend.avatar_url,
    'incoming', false
  );
end;
$$;

revoke all on function public.request_invite(text) from public, anon;
grant execute on function public.request_invite(text) to authenticated;

create or replace function public.list_connection_requests()
returns table (
  id uuid,
  from_user_id uuid,
  to_user_id uuid,
  status text,
  created_at timestamptz,
  name text,
  avatar_url text,
  incoming boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select
    r.id,
    r.from_user_id,
    r.to_user_id,
    r.status,
    r.created_at,
    coalesce(p.name, 'Alguém') as name,
    p.avatar_url,
    (r.to_user_id = auth.uid()) as incoming
  from public.connection_requests r
  join public.profiles p
    on p.id = case when r.to_user_id = auth.uid() then r.from_user_id else r.to_user_id end
  where auth.uid() is not null
    and r.status = 'pending'
    and (r.from_user_id = auth.uid() or r.to_user_id = auth.uid())
  order by r.created_at desc;
$$;

revoke all on function public.list_connection_requests() from public, anon;
grant execute on function public.list_connection_requests() to authenticated;

create or replace function public.accept_connection_request(request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  request_row public.connection_requests%rowtype;
  friend public.profiles%rowtype;
begin
  if me is null then
    raise exception 'not_authenticated';
  end if;

  select * into request_row
  from public.connection_requests
  where id = request_id
  for update;

  if not found or request_row.to_user_id <> me or request_row.status <> 'pending' then
    raise exception 'invalid_request';
  end if;

  if public.is_blocked_pair(me, request_row.from_user_id) then
    raise exception 'blocked_relationship';
  end if;

  insert into public.friendships (user_id, friend_id, circle)
  values (me, request_row.from_user_id, 'conhecidos')
  on conflict (user_id, friend_id) do nothing;

  insert into public.friendships (user_id, friend_id, circle)
  values (request_row.from_user_id, me, 'conhecidos')
  on conflict (user_id, friend_id) do nothing;

  update public.connection_requests
  set status = 'accepted', responded_at = now()
  where id = request_row.id;

  select * into friend from public.profiles where id = request_row.from_user_id;

  return jsonb_build_object(
    'status', 'accepted',
    'id', request_row.from_user_id,
    'name', coalesce(friend.name, 'Amigo'),
    'avatar_url', friend.avatar_url
  );
end;
$$;

revoke all on function public.accept_connection_request(uuid) from public, anon;
grant execute on function public.accept_connection_request(uuid) to authenticated;

create or replace function public.decline_connection_request(request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  request_row public.connection_requests%rowtype;
begin
  if me is null then
    raise exception 'not_authenticated';
  end if;

  select * into request_row
  from public.connection_requests
  where id = request_id
  for update;

  if not found or request_row.to_user_id <> me or request_row.status <> 'pending' then
    raise exception 'invalid_request';
  end if;

  update public.connection_requests
  set status = 'declined', responded_at = now()
  where id = request_row.id;

  return jsonb_build_object('status', 'declined', 'id', request_row.id);
end;
$$;

revoke all on function public.decline_connection_request(uuid) from public, anon;
grant execute on function public.decline_connection_request(uuid) to authenticated;

do $$
begin
  alter publication supabase_realtime add table public.connection_requests;
exception
  when duplicate_object then null;
end $$;
