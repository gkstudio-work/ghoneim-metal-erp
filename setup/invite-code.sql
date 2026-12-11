-- GHONEIM METAL ERP — أكواد دعوة الأجهزة (كود ٦ حروف بيحمل الدور)
-- يتشغّل على مشروع Supabase. آمن لو اتشغّل أكتر من مرة.
-- القاعدة: الدور بييجي من الدعوة مش من اللي بينضم. صاحب الشغل هو اللي بيختار
-- الدور وقت عمل الكود، والكود بيتقفل بعد أول استخدام أو بعد ٧ أيام أو لما يتلغي.

create table if not exists public.company_invites (
  code       text primary key,
  company_id uuid not null references public.companies(id) on delete cascade,
  role       text not null check (role in ('admin','accountant','store','sales','dataentry','viewer')),
  label      text,
  created_by uuid,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  used_at    timestamptz,
  used_by    uuid,
  revoked_at timestamptz
);
-- الجدول موجود من قبل بشكل ناقص: بنضيف اللي ناقص بدل ما نفترض شكله
alter table public.company_invites add column if not exists revoked_at timestamptz;
alter table public.company_invites add column if not exists label text;
alter table public.company_invites add column if not exists created_by uuid;
alter table public.company_invites add column if not exists expires_at timestamptz default (now() + interval '7 days');
alter table public.company_invites add column if not exists used_by uuid;
alter table public.company_invites add column if not exists used_at timestamptz;
-- الافتراضي القديم كان 'accountant' — بنخليه أقل صلاحية (مشاهدة) لحد ما المالك يختار
alter table public.company_invites alter column role set default 'viewer';
create index if not exists company_invites_company on public.company_invites (company_id);
alter table public.company_invites enable row level security;
-- مفيش أي سياسة قراءة/كتابة مباشرة: كل حاجة بتعدي من الدوال تحت (security definer)

-- ٠) النسخ القديمة من الدوال لازم تتشال الأول (توقيع مختلف/قيم افتراضية مختلفة)
drop function if exists public.make_invite(uuid, text, text);
drop function if exists public.join_company(text, text);
drop function if exists public.revoke_invite(text);

-- ١) عمل كود دعوة بدور محدد — للمدير في الشركة بس
create or replace function public.make_invite(cid uuid, p_role text, p_label text default null)
returns text language plpgsql security definer set search_path = public as $$
declare v_code text; v_role text;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  v_role := lower(btrim(coalesce(p_role, '')));
  if v_role not in ('admin','accountant','store','sales','dataentry','viewer') then
    raise exception 'role not allowed';
  end if;
  if not exists (select 1 from public.company_members m
                  where m.company_id = cid and m.user_id = auth.uid() and m.role = 'admin') then
    raise exception 'not allowed';
  end if;
  loop
    v_code := (select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', (random() * 31)::int + 1, 1), '')
                 from generate_series(1, 6));
    exit when not exists (select 1 from public.company_invites i where i.code = v_code);
  end loop;
  insert into public.company_invites (code, company_id, role, label, created_by)
  values (v_code, cid, v_role, p_label, auth.uid());
  return v_code;
end $$;
revoke all on function public.make_invite(uuid, text, text) from public;
grant execute on function public.make_invite(uuid, text, text) to authenticated;

-- ٢) الانضمام بالكود: الدور بيتقرا من الدعوة، والكود بيتقفل بعد الاستخدام
create or replace function public.join_company(p_code text, p_device text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare inv public.company_invites;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select * into inv from public.company_invites
   where upper(code) = upper(btrim(coalesce(p_code, '')))
     and revoked_at is null and used_at is null and expires_at > now()
   limit 1;
  if inv.code is null then return null; end if;          -- كود غلط/مستخدم/منتهي/ملغي
  insert into public.app_users (id, name)
  values (auth.uid(), coalesce(nullif(btrim(coalesce(p_device, '')), ''), 'جهاز'))
  on conflict (id) do nothing;
  insert into public.company_members (company_id, user_id, role, device_label)
  select inv.company_id, auth.uid(), inv.role, p_device
  where not exists (select 1 from public.company_members m
                     where m.company_id = inv.company_id and m.user_id = auth.uid());
  update public.company_invites set used_at = now(), used_by = auth.uid() where code = inv.code;
  return inv.company_id;
end $$;
revoke all on function public.join_company(text, text) from public;
grant execute on function public.join_company(text, text) to authenticated;

-- ٣) إلغاء كود دعوة — للمدير في نفس الشركة بس
create or replace function public.revoke_invite(p_code text)
returns boolean language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  update public.company_invites i
     set revoked_at = now()
   where upper(i.code) = upper(btrim(coalesce(p_code, '')))
     and i.revoked_at is null and i.used_at is null
     and exists (select 1 from public.company_members m
                  where m.company_id = i.company_id and m.user_id = auth.uid() and m.role = 'admin');
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke all on function public.revoke_invite(text) from public;
grant execute on function public.revoke_invite(text) to authenticated;

-- ٤) دور الجهاز في الشركة (بعد الانضمام، التطبيق بيستخدمه يظبط دور الجهاز محليًا)
create or replace function public.my_membership_role(cid uuid)
returns text language sql security definer set search_path = public stable as $$
  select m.role from public.company_members m
   where m.company_id = cid and m.user_id = auth.uid()
   limit 1;
$$;
revoke all on function public.my_membership_role(uuid) from public;
grant execute on function public.my_membership_role(uuid) to authenticated;

-- ٥) أكواد الشركة الشغالة (للعرض للمدير)
create or replace function public.list_invites(cid uuid)
returns table (code text, role text, label text, created_at timestamptz, expires_at timestamptz, used_at timestamptz, revoked_at timestamptz)
language sql security definer set search_path = public stable as $$
  select i.code, i.role, i.label, i.created_at, i.expires_at, i.used_at, i.revoked_at
    from public.company_invites i
   where i.company_id = cid
     and exists (select 1 from public.company_members m
                  where m.company_id = cid and m.user_id = auth.uid() and m.role = 'admin')
   order by i.created_at desc
   limit 50;
$$;
revoke all on function public.list_invites(uuid) from public;
grant execute on function public.list_invites(uuid) to authenticated;
