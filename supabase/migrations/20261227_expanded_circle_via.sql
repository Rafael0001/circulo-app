-- Inclui, para cada pessoa da rede, o nome de quem faz a ponte até ela.
-- 2º grau: um amigo direto. 3º grau: um amigo de amigo.

create or replace function public.expanded_circle_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  first_ids uuid[] := '{}';
  second_ids uuid[] := '{}';
  third_ids uuid[] := '{}';
  second_count integer := 0;
  third_count integer := 0;
  via jsonb := '{}'::jsonb;
begin
  if me is null then
    return jsonb_build_object(
      'friends_of_friends', 0,
      'expanded_circle', 0,
      'circle_ids', '[]'::jsonb,
      'author_ids', '[]'::jsonb,
      'via', '{}'::jsonb
    );
  end if;

  select coalesce(array_agg(distinct f.friend_id), '{}')
    into first_ids
  from public.friendships f
  where f.user_id = me
    and f.friend_id <> me
    and not public.is_blocked_pair(me, f.friend_id)
    and exists (
      select 1
      from public.friendships reverse_edge
      where reverse_edge.user_id = f.friend_id
        and reverse_edge.friend_id = me
    );

  select coalesce(array_agg(distinct f.friend_id), '{}')
    into second_ids
  from public.friendships f
  where f.user_id = any (first_ids)
    and f.friend_id <> me
    and not (f.friend_id = any (first_ids))
    and not public.is_blocked_pair(me, f.friend_id)
    and not public.is_blocked_pair(f.user_id, f.friend_id)
    and exists (
      select 1
      from public.friendships reverse_edge
      where reverse_edge.user_id = f.friend_id
        and reverse_edge.friend_id = f.user_id
    );

  select coalesce(array_agg(distinct f.friend_id), '{}')
    into third_ids
  from public.friendships f
  where f.user_id = any (second_ids)
    and f.friend_id <> me
    and not (f.friend_id = any (first_ids))
    and not (f.friend_id = any (second_ids))
    and not public.is_blocked_pair(me, f.friend_id)
    and not public.is_blocked_pair(f.user_id, f.friend_id)
    and exists (
      select 1
      from public.friendships reverse_edge
      where reverse_edge.user_id = f.friend_id
        and reverse_edge.friend_id = f.user_id
    );

  second_count := coalesce(array_length(second_ids, 1), 0);
  third_count := coalesce(array_length(third_ids, 1), 0);

  select coalesce(jsonb_object_agg(person_id::text, payload), '{}'::jsonb)
    into via
  from (
    select distinct on (bridge.friend_id)
      bridge.friend_id as person_id,
      jsonb_build_object(
        'degree', 2,
        'name', coalesce(nullif(trim(connector.name), ''), 'Amigo')
      ) as payload
    from public.friendships bridge
    join public.profiles connector
      on connector.id = bridge.user_id
    where bridge.user_id = any (first_ids)
      and bridge.friend_id = any (second_ids)
      and not public.is_blocked_pair(me, bridge.user_id)
      and not public.is_blocked_pair(bridge.user_id, bridge.friend_id)
      and exists (
        select 1
        from public.friendships reverse_edge
        where reverse_edge.user_id = bridge.friend_id
          and reverse_edge.friend_id = bridge.user_id
      )
    order by bridge.friend_id, coalesce(nullif(trim(connector.name), ''), 'Amigo')
  ) second_via;

  select coalesce(via, '{}'::jsonb) || coalesce(jsonb_object_agg(person_id::text, payload), '{}'::jsonb)
    into via
  from (
    select distinct on (bridge.friend_id)
      bridge.friend_id as person_id,
      jsonb_build_object(
        'degree', 3,
        'name', coalesce(nullif(trim(connector.name), ''), 'Amigo')
      ) as payload
    from public.friendships bridge
    join public.profiles connector
      on connector.id = bridge.user_id
    where bridge.user_id = any (second_ids)
      and bridge.friend_id = any (third_ids)
      and not public.is_blocked_pair(me, bridge.user_id)
      and not public.is_blocked_pair(bridge.user_id, bridge.friend_id)
      and exists (
        select 1
        from public.friendships reverse_edge
        where reverse_edge.user_id = bridge.friend_id
          and reverse_edge.friend_id = bridge.user_id
      )
    order by bridge.friend_id, coalesce(nullif(trim(connector.name), ''), 'Amigo')
  ) third_via;

  return jsonb_build_object(
    'friends_of_friends', second_count,
    'expanded_circle', second_count + third_count,
    'circle_ids', to_jsonb(second_ids),
    'author_ids', to_jsonb(second_ids || third_ids),
    'via', coalesce(via, '{}'::jsonb)
  );
end;
$$;

revoke all on function public.expanded_circle_overview() from public, anon;
grant execute on function public.expanded_circle_overview() to authenticated;
