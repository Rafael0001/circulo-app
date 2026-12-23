-- Conta pessoas únicas de 2º e 3º grau a partir das amizades existentes.
-- Não expõe listas de conexões de outras pessoas e respeita bloqueios.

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
begin
  if me is null then
    return jsonb_build_object(
      'friends_of_friends', 0,
      'expanded_circle', 0,
      'circle_ids', '[]'::jsonb,
      'author_ids', '[]'::jsonb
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

  return jsonb_build_object(
    'friends_of_friends', second_count,
    'expanded_circle', second_count + third_count,
    'circle_ids', to_jsonb(second_ids),
    'author_ids', to_jsonb(second_ids || third_ids)
  );
end;
$$;

revoke all on function public.expanded_circle_overview() from public, anon;
grant execute on function public.expanded_circle_overview() to authenticated;
