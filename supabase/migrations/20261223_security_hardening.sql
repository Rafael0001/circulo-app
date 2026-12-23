-- Endurece amizades, convites, updates de Pulso e funcoes internas.

drop policy if exists friendships_insert on public.friendships;

create or replace function public.is_blocked_pair(user_a uuid, user_b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.connection_blocks
    where (blocker_id = user_a and blocked_id = user_b)
       or (blocker_id = user_b and blocked_id = user_a)
  );
$$;

revoke all on function public.is_blocked_pair(uuid, uuid) from public, anon, authenticated;

create or replace function public.can_view_pulso(author_id uuid, visibility text, include_inner boolean)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    author_id = auth.uid()
    or (
      auth.uid() is not null
      and not public.is_blocked_pair(author_id, auth.uid())
      and exists (
        select 1
        from public.friendships f
        where f.user_id = author_id
          and f.friend_id = auth.uid()
          and public.pulso_reaches_circle(
            author_id,
            visibility,
            f.circle,
            coalesce(include_inner, true)
          )
      )
    );
$$;

create or replace function public.is_blocked(user_a uuid, user_b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    auth.uid() is not null
    and (auth.uid() = user_a or auth.uid() = user_b)
    and public.is_blocked_pair(user_a, user_b);
$$;

create or replace function public.list_mutual_friends(target uuid)
returns table (
  id uuid,
  name text,
  avatar_url text
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null or target is null or target = me then
    return;
  end if;

  if public.is_blocked_pair(me, target) then
    return;
  end if;

  if not exists (
    select 1
    from public.friendships
    where user_id = me and friend_id = target
  ) then
    return;
  end if;

  return query
  select
    p.id,
    coalesce(p.name, 'Amigo') as name,
    p.avatar_url
  from public.friendships mine
  inner join public.friendships theirs
    on theirs.user_id = target
   and theirs.friend_id = mine.friend_id
  inner join public.profiles p
    on p.id = mine.friend_id
  where mine.user_id = me
    and mine.friend_id <> target
    and not public.is_blocked_pair(me, mine.friend_id)
    and not public.is_blocked_pair(target, mine.friend_id)
  order by coalesce(p.name, 'Amigo');
end;
$$;

revoke all on function public.is_blocked(uuid, uuid) from public, anon;
grant execute on function public.is_blocked(uuid, uuid) to authenticated;

revoke all on function public.can_view_pulso(uuid, text) from public, anon;
revoke all on function public.can_view_pulso(uuid, text, boolean) from public, anon;
grant execute on function public.can_view_pulso(uuid, text) to authenticated;
grant execute on function public.can_view_pulso(uuid, text, boolean) to authenticated;

revoke all on function public.list_mutual_friends(uuid) from public, anon;
grant execute on function public.list_mutual_friends(uuid) to authenticated;

revoke all on function public.circle_rank(text) from public, anon, authenticated;
revoke all on function public.circle_rank(uuid, text) from public, anon, authenticated;
revoke all on function public.pulso_reaches_circle(text, text) from public, anon, authenticated;
revoke all on function public.pulso_reaches_circle(text, text, boolean) from public, anon, authenticated;
revoke all on function public.pulso_reaches_circle(uuid, text, text, boolean) from public, anon, authenticated;

create or replace function public.pulso_push_recipient_ids(p_pulso_id uuid)
returns table (user_id uuid)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  pulso_row public.pulsos%rowtype;
begin
  select * into pulso_row
  from public.pulsos
  where id = p_pulso_id;

  if not found then
    return;
  end if;

  if pulso_row.expires_at is not null and pulso_row.expires_at <= now() then
    return;
  end if;

  return query
  select f.friend_id
  from public.friendships f
  left join public.notification_preferences np
    on np.user_id = f.friend_id
  where f.user_id = pulso_row.user_id
    and f.friend_id <> pulso_row.user_id
    and not public.is_blocked_pair(pulso_row.user_id, f.friend_id)
    and public.pulso_reaches_circle(
      pulso_row.user_id,
      pulso_row.circle_visibility,
      f.circle,
      coalesce(pulso_row.include_inner, true)
    )
    and not exists (
      select 1
      from public.friendships viewer_side
      where viewer_side.user_id = f.friend_id
        and viewer_side.friend_id = pulso_row.user_id
        and viewer_side.muted = true
    )
    and coalesce(np.pulso_filter, 'all') <> 'none'
    and (
      coalesce(np.pulso_filter, 'all') = 'all'
      or (
        coalesce(np.pulso_filter, 'all') = 'urgent'
        and pulso_row.is_urgente = true
      )
    )
    and (
      coalesce(np.all_circles, true) = true
      or exists (
        select 1
        from public.friendships viewer_circle
        where viewer_circle.user_id = f.friend_id
          and viewer_circle.friend_id = pulso_row.user_id
          and viewer_circle.circle = any (coalesce(np.circle_ids, '{}'::text[]))
      )
    );
end;
$$;

revoke all on function public.pulso_push_recipient_ids(uuid) from public, anon, authenticated;
grant execute on function public.pulso_push_recipient_ids(uuid) to service_role;

create or replace function public.accept_invite(invite_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  session_row public.qr_sessions%rowtype;
  friend public.profiles%rowtype;
  already boolean := false;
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

  select exists (
    select 1 from public.friendships where user_id = me and friend_id = friend.id
  ) into already;

  insert into public.friendships (user_id, friend_id, circle)
  values (me, friend.id, 'conhecidos')
  on conflict (user_id, friend_id) do nothing;

  insert into public.friendships (user_id, friend_id, circle)
  values (friend.id, me, 'conhecidos')
  on conflict (user_id, friend_id) do nothing;

  if not exists (select 1 from public.friendships where user_id = me and friend_id = friend.id)
     or not exists (select 1 from public.friendships where user_id = friend.id and friend_id = me) then
    raise exception 'incomplete_relationship';
  end if;

  delete from public.qr_sessions where token = session_row.token;

  return jsonb_build_object(
    'status', case when already then 'already' else 'created' end,
    'id', friend.id,
    'name', coalesce(friend.name, 'Amigo'),
    'avatar_url', friend.avatar_url
  );
end;
$$;

revoke all on function public.accept_invite(text) from public, anon;
grant execute on function public.accept_invite(text) to authenticated;

create or replace function public.freeze_pulso_child_keys()
returns trigger
language plpgsql
as $$
begin
  if new.pulso_id is distinct from old.pulso_id or new.user_id is distinct from old.user_id then
    raise exception 'immutable_pulso_child';
  end if;
  return new;
end;
$$;

drop trigger if exists pulso_comments_freeze_keys on public.pulso_comments;
create trigger pulso_comments_freeze_keys
  before update on public.pulso_comments
  for each row
  execute function public.freeze_pulso_child_keys();

drop trigger if exists pulso_photos_freeze_keys on public.pulso_photos;
create trigger pulso_photos_freeze_keys
  before update on public.pulso_photos
  for each row
  execute function public.freeze_pulso_child_keys();

drop trigger if exists pulso_reactions_freeze_keys on public.pulso_reactions;
create trigger pulso_reactions_freeze_keys
  before update on public.pulso_reactions
  for each row
  execute function public.freeze_pulso_child_keys();

drop policy if exists pulso_photos_insert on public.pulso_photos;
create policy pulso_photos_insert
  on public.pulso_photos
  for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and storage_path like (auth.uid()::text || '/%')
    and exists (
      select 1
      from public.pulsos p
      where p.id = pulso_photos.pulso_id
        and p.user_id = auth.uid()
    )
  );

drop policy if exists pulso_photos_update on public.pulso_photos;
create policy pulso_photos_update
  on public.pulso_photos
  for update
  to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and storage_path like (auth.uid()::text || '/%')
  );

drop policy if exists pulso_comments_update on public.pulso_comments;
create policy pulso_comments_update
  on public.pulso_comments
  for update
  to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and char_length(content) >= 1
    and char_length(content) <= 280
  );
