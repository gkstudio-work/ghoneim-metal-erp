-- GHONEIM METAL ERP — إعداد قاعدة البيانات المشتركة (تشغيل مرة واحدة على مشروع Supabase)
create extension if not exists pgcrypto;

create table if not exists public.gm_state (
  id text primary key,
  doc jsonb not null default '{}'::jsonb,
  rev integer not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.gm_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'user',
  created_at timestamptz not null default now()
);

alter table public.gm_state enable row level security;
alter table public.gm_members enable row level security;

create or replace function public.gm_is_member(uid uuid) returns boolean
language sql security definer set search_path = public stable as $$
  select exists(select 1 from public.gm_members m where m.user_id = uid);
$$;

create or replace function public.gm_is_owner(uid uuid) returns boolean
language sql security definer set search_path = public stable as $$
  select exists(select 1 from public.gm_members m where m.user_id = uid and m.role = 'owner');
$$;

revoke all on function public.gm_is_member(uuid) from public;
revoke all on function public.gm_is_owner(uuid) from public;
grant execute on function public.gm_is_member(uuid) to authenticated;
grant execute on function public.gm_is_owner(uuid) to authenticated;

drop policy if exists gm_state_select on public.gm_state;
create policy gm_state_select on public.gm_state for select to authenticated using (public.gm_is_member(auth.uid()));
drop policy if exists gm_state_insert on public.gm_state;
create policy gm_state_insert on public.gm_state for insert to authenticated with check (public.gm_is_member(auth.uid()));
drop policy if exists gm_state_update on public.gm_state;
create policy gm_state_update on public.gm_state for update to authenticated using (public.gm_is_member(auth.uid())) with check (public.gm_is_member(auth.uid()));

drop policy if exists gm_members_select on public.gm_members;
create policy gm_members_select on public.gm_members for select to authenticated using (public.gm_is_member(auth.uid()));
drop policy if exists gm_members_owner_all on public.gm_members;
create policy gm_members_owner_all on public.gm_members for all to authenticated using (public.gm_is_owner(auth.uid())) with check (public.gm_is_owner(auth.uid()));

-- الإيميل المسموح له بالملكية (يتغير من هنا لو حب)
-- قبل الإضافة: تأكيد الإيميل تلقائياً عشان مايحتاجش يفتح رسالة تأكيد
create or replace function public.gm_confirm_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if lower(new.email) in (lower('m01025563612@gmail.com'), lower('work.gkstudio@gmail.com')) and new.email_confirmed_at is null then
    new.email_confirmed_at := now();
  end if;
  return new;
end $$;

drop trigger if exists gm_confirm_owner_trg on auth.users;
create trigger gm_confirm_owner_trg before insert on auth.users for each row execute function public.gm_confirm_owner();

-- بعد الإضافة: العضوية كمالك
create or replace function public.gm_grant_owner() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  is_known boolean;
  is_first boolean;
begin
  is_known := lower(new.email) in (lower('m01025563612@gmail.com'), lower('work.gkstudio@gmail.com'));
  is_first := not exists (select 1 from public.gm_members);
  if is_known or is_first then
    insert into public.gm_members(user_id, role) values (new.id, 'owner')
    on conflict (user_id) do update set role = 'owner';
  end if;
  return new;
end $$;

drop trigger if exists gm_grant_owner_trg on auth.users;
create trigger gm_grant_owner_trg after insert on auth.users for each row execute function public.gm_grant_owner();

-- لو الحساب اتعمل قبل تشغيل السكربت
insert into public.gm_members(user_id, role)
select id, 'owner' from auth.users
where lower(email) in (lower('m01025563612@gmail.com'), lower('work.gkstudio@gmail.com'))
   or not exists (select 1 from public.gm_members)
order by created_at asc
limit 1
on conflict (user_id) do update set role = 'owner';
