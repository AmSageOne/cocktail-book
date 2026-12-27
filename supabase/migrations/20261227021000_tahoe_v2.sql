create schema tahoe_private;
revoke all on schema tahoe_private from public;
grant usage on schema tahoe_private to authenticated;

create table public.tahoe_bars (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80)
);
create table public.tahoe_members (
  bar_id uuid not null references public.tahoe_bars(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('viewer', 'editor')),
  primary key (bar_id, user_id)
);
create index on public.tahoe_bars(owner_id);
create index on public.tahoe_members(user_id);
create table public.tahoe_entries (
  bar_id uuid not null references public.tahoe_bars(id) on delete cascade,
  kind text not null check (kind in ('inventory', 'recipe', 'substitution', 'favorite')),
  subject text not null default '',
  item text not null check (length(item) between 1 and 300),
  value jsonb not null check (pg_column_size(value) <= 16384),
  primary key (bar_id, kind, subject, item),
  check ((kind = 'favorite' and subject <> '') or (kind <> 'favorite' and subject = ''))
);

create function tahoe_private.bar_role(target uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when b.owner_id = (select auth.uid()) then 'owner'
    else m.role
  end
  from public.tahoe_bars b
  left join public.tahoe_members m on m.bar_id = b.id and m.user_id = (select auth.uid())
  where b.id = target and (select auth.uid()) is not null
$$;
revoke all on function tahoe_private.bar_role(uuid) from public, anon, authenticated;
grant execute on function tahoe_private.bar_role(uuid) to authenticated;

alter table public.tahoe_bars enable row level security;
alter table public.tahoe_members enable row level security;
alter table public.tahoe_entries enable row level security;
revoke all on public.tahoe_bars, public.tahoe_members, public.tahoe_entries from public, anon, authenticated;
grant select, insert on public.tahoe_bars to authenticated;
grant select, insert, update, delete on public.tahoe_members to authenticated;
grant select, insert, update on public.tahoe_entries to authenticated;

create policy bar_read on public.tahoe_bars for select to authenticated
using (owner_id = (select auth.uid()) or tahoe_private.bar_role(id) is not null);
create policy bar_create on public.tahoe_bars for insert to authenticated
with check (owner_id = (select auth.uid()));
create policy members_read on public.tahoe_members for select to authenticated
using (user_id = (select auth.uid()) or tahoe_private.bar_role(bar_id) = 'owner');
create policy members_manage on public.tahoe_members for all to authenticated
using (tahoe_private.bar_role(bar_id) = 'owner')
with check (tahoe_private.bar_role(bar_id) = 'owner' and user_id <> (select auth.uid()));
create policy entries_read on public.tahoe_entries for select to authenticated
using (tahoe_private.bar_role(bar_id) is not null
  and (kind <> 'favorite' or subject = (select auth.uid())::text));
create policy entries_insert on public.tahoe_entries for insert to authenticated
with check (
  (kind = 'favorite' and subject = (select auth.uid())::text and tahoe_private.bar_role(bar_id) is not null)
  or (kind <> 'favorite' and tahoe_private.bar_role(bar_id) in ('owner', 'editor')));
create policy entries_update on public.tahoe_entries for update to authenticated
using (
  (kind = 'favorite' and subject = (select auth.uid())::text and tahoe_private.bar_role(bar_id) is not null)
  or (kind <> 'favorite' and tahoe_private.bar_role(bar_id) in ('owner', 'editor')))
with check (
  (kind = 'favorite' and subject = (select auth.uid())::text and tahoe_private.bar_role(bar_id) is not null)
  or (kind <> 'favorite' and tahoe_private.bar_role(bar_id) in ('owner', 'editor')));

-- Primary keys stay fixed, including when an editor belongs to multiple bars.
revoke update on public.tahoe_entries from authenticated;
grant update (value) on public.tahoe_entries to authenticated;
revoke update on public.tahoe_members from authenticated;
grant update (role) on public.tahoe_members to authenticated;

create function public.tahoe_put(target uuid, changes jsonb) returns void
language sql security invoker set search_path = '' as $$
  insert into public.tahoe_entries(bar_id, kind, subject, item, value)
  select target, x.kind,
    case when x.kind = 'favorite' then (select auth.uid())::text else '' end,
    x.item, x.value
  from jsonb_to_recordset(changes) as x(kind text, item text, value jsonb)
  on conflict (bar_id, kind, subject, item) do update set value = excluded.value
$$;
revoke all on function public.tahoe_put(uuid,jsonb) from public, anon, authenticated;
grant execute on function public.tahoe_put(uuid,jsonb) to authenticated;
