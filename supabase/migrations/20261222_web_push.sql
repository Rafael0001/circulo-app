-- Web Push: subscriptions por dispositivo e despacho idempotente por Pulso.

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint push_subscriptions_endpoint_key unique (endpoint)
);

create index if not exists push_subscriptions_user_idx
  on public.push_subscriptions (user_id);

comment on table public.push_subscriptions is
  'Assinaturas Web Push por usuario e dispositivo. O envio ocorre so no backend.';

alter table public.push_subscriptions enable row level security;

drop policy if exists push_subscriptions_select on public.push_subscriptions;
create policy push_subscriptions_select
  on public.push_subscriptions
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists push_subscriptions_insert on public.push_subscriptions;
create policy push_subscriptions_insert
  on public.push_subscriptions
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists push_subscriptions_update on public.push_subscriptions;
create policy push_subscriptions_update
  on public.push_subscriptions
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists push_subscriptions_delete on public.push_subscriptions;
create policy push_subscriptions_delete
  on public.push_subscriptions
  for delete
  to authenticated
  using (user_id = (select auth.uid()));

grant select, insert, update, delete on public.push_subscriptions to authenticated;
grant select, insert, update, delete on public.push_subscriptions to service_role;

create table if not exists public.pulso_push_dispatches (
  pulso_id uuid primary key references public.pulsos (id) on delete cascade,
  dispatched_at timestamptz not null default now(),
  recipient_count integer not null default 0
);

comment on table public.pulso_push_dispatches is
  'Evita envio duplicado de Push para o mesmo Pulso.';

alter table public.pulso_push_dispatches enable row level security;

revoke all on public.pulso_push_dispatches from anon, authenticated;
grant select, insert, update, delete on public.pulso_push_dispatches to service_role;

-- Destinatarios elegiveis: visibilidade, bloqueio, mute e preferencias.
-- Nao inclui o autor. Execucao apenas com service_role.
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
    and not public.is_blocked(pulso_row.user_id, f.friend_id)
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

grant select on public.pulsos to service_role;
grant select on public.friendships to service_role;
grant select on public.notification_preferences to service_role;
grant select on public.profiles to service_role;
grant select on public.connection_blocks to service_role;
grant select on public.user_circles to service_role;
