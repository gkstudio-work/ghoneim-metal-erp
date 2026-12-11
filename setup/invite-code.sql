-- GHONEIM METAL ERP — كود دعوة ٦ حروف للانضمام لشركة موجودة
-- يتشغّل مرة واحدة على مشروع Supabase (SQL editor أو service_role).
-- من غيره الجهاز التاني مابيقدرش يلاقي شركة الجهاز الأول: RLS مابيسمحش
-- لأي مستخدم يقرا شركة مش عضو فيها، وجدول companies مفيهوش عمود كود.

-- 1) عمود الكود على الشركة
alter table public.companies add column if not exists code text;
create unique index if not exists companies_code_uniq on public.companies (upper(code)) where code is not null;

-- 2) توليد كود من غير حروف بتتلخبط في الكلام (بدون O/0 وI/1)
create or replace function public.gm_new_code() returns text
language sql volatile as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', (random() * 31)::int + 1, 1), '')
  from generate_series(1, 6);
$$;

-- 3) كل شركة موجودة بتاخد كود
update public.companies set code = public.gm_new_code() where code is null or code = '';

-- 4) كود شركتي (للعرض على الجهاز الأول) — بترجع بس لو المستخدم عضو فيها
create or replace function public.gm_my_code(p_company uuid)
returns text language sql security definer set search_path = public stable as $$
  select c.code from public.companies c
  where c.id = p_company
    and exists (select 1 from public.company_members m where m.company_id = p_company and m.user_id = auth.uid());
$$;
revoke all on function public.gm_my_code(uuid) from public;
grant execute on function public.gm_my_code(uuid) to authenticated;

-- 5) الانضمام بالكود: بترجع معرّف الشركة وتضيف العضوية للمستخدم الحالي
create or replace function public.gm_join_company(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  cid uuid;
  nm  text;
begin
  if auth.uid() is null then
    raise exception 'لازم تسجيل دخول';
  end if;
  select id, name into cid, nm from public.companies
   where upper(code) = upper(trim(p_code)) limit 1;
  if cid is null then
    return null;                     -- كود غلط: مفيش أي شركة
  end if;
  /* لازم صف في app_users الأول: company_members.user_id مفتاح خارجي عليه */
  insert into public.app_users (id, name) values (auth.uid(), 'جهاز')
  on conflict (id) do nothing;
  /* الدور المسموح في القيد company_members_role_check:
     admin / accountant / store / sales / dataentry / viewer — بنستخدم admin
     زي ما التطبيق بيعمل مع الجهاز اللي بينشئ الشركة */
  insert into public.company_members (company_id, user_id, role, device_label)
  select cid, auth.uid(), 'admin', 'جهاز'
  where not exists (
    select 1 from public.company_members m
     where m.company_id = cid and m.user_id = auth.uid()
  );
  return cid;
end $$;
revoke all on function public.gm_join_company(text) from public;
grant execute on function public.gm_join_company(text) to authenticated;

-- ملاحظة: مفيش أي قراءة عامة للشركات. الكود بيدخل على الدالة بس،
-- والدالة بترجّع معرّف الشركة من غير ما تكشف أي شركة تانية.
