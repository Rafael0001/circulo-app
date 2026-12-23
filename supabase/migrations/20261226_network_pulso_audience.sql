-- Pulsos da rede: amigos de amigos ou círculo expandido.
-- Pulsos dos círculos individuais continuam com audience = circles.

alter table public.pulsos
  add column if not exists audience text not null default 'circles';

alter table public.pulsos
  drop constraint if exists pulsos_audience_check;

alter table public.pulsos
  add constraint pulsos_audience_check
  check (audience in ('circles', 'friends_of_friends', 'expanded_circle'));

create index if not exists pulsos_audience_idx
  on public.pulsos (audience, created_at desc);

create or replace function public.are_connected(user_a uuid, user_b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    user_a is not null
    and user_b is not null
    and user_a <> user_b
    and not public.is_blocked_pair(user_a, user_b)
    and exists (
      select 1
      from public.friendships f
      where f.user_id = user_a
        and f.friend_id = user_b
    )
    and exists (
      select 1
      from public.friendships f
      where f.user_id = user_b
        and f.friend_id = user_a
    );
$$;

create or replace function public.network_degree(author_id uuid, viewer_id uuid)
returns integer
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if author_id is null or viewer_id is null then
    return null;
  end if;

  if author_id = viewer_id then
    return 0;
  end if;

  if public.is_blocked_pair(author_id, viewer_id) then
    return null;
  end if;

  if public.are_connected(author_id, viewer_id) then
    return 1;
  end if;

  if exists (
    select 1
    from public.friendships mid
    where mid.user_id = author_id
      and public.are_connected(author_id, mid.friend_id)
      and public.are_connected(mid.friend_id, viewer_id)
  ) then
    return 2;
  end if;

  if exists (
    select 1
    from public.friendships first_hop
    join public.friendships second_hop
      on second_hop.user_id = first_hop.friend_id
    where first_hop.user_id = author_id
      and public.are_connected(author_id, first_hop.friend_id)
      and public.are_connected(first_hop.friend_id, second_hop.friend_id)
      and public.are_connected(second_hop.friend_id, viewer_id)
      and second_hop.friend_id <> author_id
      and not public.are_connected(author_id, second_hop.friend_id)
  ) then
    return 3;
  end if;

  return null;
end;
$$;

create or replace function public.can_view_pulso(
  author_id uuid,
  visibility text,
  include_inner boolean,
  audience text
)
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
      and (
        (
          coalesce(audience, 'circles') = 'circles'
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
        )
        or (
          audience = 'friends_of_friends'
          and public.network_degree(author_id, auth.uid()) = 2
        )
        or (
          audience = 'expanded_circle'
          and public.network_degree(author_id, auth.uid()) in (2, 3)
        )
      )
    );
$$;

create or replace function public.can_view_pulso(author_id uuid, visibility text, include_inner boolean)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.can_view_pulso(author_id, visibility, include_inner, 'circles');
$$;

create or replace function public.can_view_pulso(author_id uuid, visibility text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.can_view_pulso(author_id, visibility, true, 'circles');
$$;

revoke all on function public.are_connected(uuid, uuid) from public, anon, authenticated;
revoke all on function public.network_degree(uuid, uuid) from public, anon, authenticated;
revoke all on function public.can_view_pulso(uuid, text, boolean, text) from public, anon;
grant execute on function public.can_view_pulso(uuid, text, boolean, text) to authenticated;
revoke all on function public.can_view_pulso(uuid, text, boolean) from public, anon;
grant execute on function public.can_view_pulso(uuid, text, boolean) to authenticated;
revoke all on function public.can_view_pulso(uuid, text) from public, anon;
grant execute on function public.can_view_pulso(uuid, text) to authenticated;

drop policy if exists pulsos_select on public.pulsos;
create policy pulsos_select
  on public.pulsos
  for select
  to authenticated
  using (
    public.can_view_pulso(user_id, circle_visibility, include_inner, audience)
    and (expires_at is null or expires_at > now())
  );

drop policy if exists pulso_photos_select on public.pulso_photos;
create policy pulso_photos_select
  on public.pulso_photos
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.pulsos p
      where p.id = pulso_photos.pulso_id
        and public.can_view_pulso(p.user_id, p.circle_visibility, p.include_inner, p.audience)
        and (p.expires_at is null or p.expires_at > now())
    )
  );

drop policy if exists pulso_comments_select on public.pulso_comments;
create policy pulso_comments_select
  on public.pulso_comments
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.pulsos p
      where p.id = pulso_comments.pulso_id
        and public.can_view_pulso(p.user_id, p.circle_visibility, p.include_inner, p.audience)
        and (p.expires_at is null or p.expires_at > now())
    )
    and (
      user_id = auth.uid()
      or not public.is_blocked(user_id, auth.uid())
    )
  );

drop policy if exists pulso_comments_insert on public.pulso_comments;
create policy pulso_comments_insert
  on public.pulso_comments
  for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1
      from public.pulsos p
      where p.id = pulso_comments.pulso_id
        and public.can_view_pulso(p.user_id, p.circle_visibility, p.include_inner, p.audience)
        and (p.expires_at is null or p.expires_at > now())
    )
  );

drop policy if exists pulso_reactions_select on public.pulso_reactions;
create policy pulso_reactions_select
  on public.pulso_reactions
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.pulsos p
      where p.id = pulso_reactions.pulso_id
        and public.can_view_pulso(p.user_id, p.circle_visibility, p.include_inner, p.audience)
    )
    and (
      user_id = (select auth.uid())
      or not public.is_blocked(user_id, (select auth.uid()))
    )
  );

drop policy if exists pulso_reactions_insert on public.pulso_reactions;
create policy pulso_reactions_insert
  on public.pulso_reactions
  for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.pulsos p
      where p.id = pulso_reactions.pulso_id
        and public.can_view_pulso(p.user_id, p.circle_visibility, p.include_inner, p.audience)
    )
  );

drop policy if exists pulso_hides_insert on public.pulso_hides;
create policy pulso_hides_insert
  on public.pulso_hides
  for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.pulsos p
      where p.id = pulso_hides.pulso_id
        and public.can_view_pulso(p.user_id, p.circle_visibility, p.include_inner, p.audience)
    )
  );

drop policy if exists profiles_select_visible_pulso on public.profiles;
create policy profiles_select_visible_pulso
  on public.profiles
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.pulsos p
      where p.user_id = profiles.id
    )
    or exists (
      select 1
      from public.pulso_comments c
      where c.user_id = profiles.id
    )
    or exists (
      select 1
      from public.pulso_reactions r
      where r.user_id = profiles.id
    )
  );

update storage.buckets
set
  file_size_limit = 20971520,
  allowed_mime_types = array[
    'image/jpeg',
    'image/png',
    'image/webp',
    'video/mp4',
    'video/webm',
    'video/quicktime'
  ]
where id = 'pulso-photos';
