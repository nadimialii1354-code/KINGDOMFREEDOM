-- KINGDOMFREEDOM LiveKit call invitation schema.
-- Applied to Supabase project ywgxvigapeeiiorqfpui on 2026-12-15.

alter table public.call_sessions
  add column if not exists room_name text unique,
  add column if not exists call_type text not null default 'direct'
    check (call_type in ('direct','group'));

create table if not exists public.call_participants (
  id uuid primary key default gen_random_uuid(),
  call_session_id uuid not null references public.call_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  invited_by uuid not null references auth.users(id) on delete cascade,
  status text not null default 'invited'
    check (status in ('invited','accepted','declined','left')),
  created_at timestamptz not null default now(),
  unique (call_session_id, user_id)
);

create index if not exists call_participants_user_status_idx
  on public.call_participants (user_id, status);
create index if not exists call_participants_session_idx
  on public.call_participants (call_session_id);

// Enable realtime delivery for incoming call invitations.
do $
begin
  alter publication supabase_realtime add table public.call_participants;
exception
  when duplicate_object then null;
end
$;

alter table public.call_participants enable row level security;
grant select, insert on public.call_participants to authenticated;
grant update (status) on public.call_participants to authenticated;

drop policy if exists call_participants_select_own_or_inviter on public.call_participants;
create policy call_participants_select_own_or_inviter
on public.call_participants for select to authenticated
using (user_id = (select auth.uid()) or invited_by = (select auth.uid()) or is_admin());

drop policy if exists call_participants_insert_by_caller on public.call_participants;
create policy call_participants_insert_by_caller
on public.call_participants for insert to authenticated
with check (
  invited_by = (select auth.uid())
  and is_approved_member()
  and exists (
    select 1 from public.call_sessions s
    where s.id = call_session_id and s.caller_id = (select auth.uid())
  )
);

drop policy if exists call_participants_update_own_status on public.call_participants;
create policy call_participants_update_own_status
on public.call_participants for update to authenticated
using (user_id = (select auth.uid()) and is_approved_member())
with check (user_id = (select auth.uid()) and is_approved_member());

drop policy if exists call_sessions_invited_participant_select on public.call_sessions;
create policy call_sessions_invited_participant_select
on public.call_sessions for select to authenticated
using (
  is_approved_member()
  and exists (
    select 1 from public.call_participants cp
    where cp.call_session_id = id and cp.user_id = (select auth.uid())
  )
);
