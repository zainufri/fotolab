-- Jalankan sekali di Supabase Dashboard > SQL Editor. Aman diulang.
create table if not exists public.presets (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name       text not null,
  data       jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists presets_user_id_idx on public.presets (user_id);

create or replace function public.presets_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists presets_touch on public.presets;
create trigger presets_touch before update on public.presets
  for each row execute function public.presets_touch();

alter table public.presets enable row level security;

revoke all on public.presets from anon;
grant select, insert, update, delete on public.presets to authenticated;

drop policy if exists presets_select on public.presets;
create policy presets_select on public.presets for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists presets_insert on public.presets;
create policy presets_insert on public.presets for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists presets_update on public.presets;
create policy presets_update on public.presets for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists presets_delete on public.presets;
create policy presets_delete on public.presets for delete to authenticated
  using ((select auth.uid()) = user_id);
