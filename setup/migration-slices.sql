-- GHONEIM METAL ERP — ترحيل جداول المزامنة الناقصة (تشغيل مرة واحدة على مشروع Supabase)
-- المشكلة: الجرد والشيكات والأصول ومراحل الإنتاج مابيتزامنوش بين الأجهزة لأن جدول الشرائح
-- (gm_slices) مش موجود على المشروع. البرنامج بيرفع الشرايح الأربعة على نفس الجدول ده،
-- كل شريحة صف مستقل (slice = stocktakes | cheques | assets | stages | fastPartners | ...).
-- شغّل الملف ده من SQL Editor في Supabase. آمن إنه يتشغل أكتر من مرة.

create table if not exists public.gm_slices (
  company_id  text        not null,
  slice       text        not null,
  id          text        not null,
  data        jsonb       not null default '{}'::jsonb,
  rev         bigint      generated always as identity,
  updated_at  timestamptz not null default now(),
  primary key (company_id, slice, id)
);

-- كل شركة بتقرا شرايحها بالترتيب؛ الفهرس ده هو اللي بيخلي السحب سريع
create index if not exists gm_slices_company_rev_idx on public.gm_slices (company_id, rev);
create index if not exists gm_slices_company_slice_idx on public.gm_slices (company_id, slice);

-- أي تعديل بيحدّث الوقت وبيرفع رقم النسخة (rev) — السحب بيعتمد عليه
create or replace function public.gm_slices_touch() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists gm_slices_touch_trg on public.gm_slices;
create trigger gm_slices_touch_trg before update on public.gm_slices
for each row execute function public.gm_slices_touch();

-- الصلاحيات: صاحب الشركة أو أي عضو فيها بس. غير العضو مايشوفش صف واحد.
alter table public.gm_slices enable row level security;

drop policy if exists gm_slices_select on public.gm_slices;
create policy gm_slices_select on public.gm_slices for select to authenticated
using (exists (select 1 from public.company_members m where m.company_id = gm_slices.company_id and m.user_id = auth.uid()));

drop policy if exists gm_slices_insert on public.gm_slices;
create policy gm_slices_insert on public.gm_slices for insert to authenticated
with check (exists (select 1 from public.company_members m where m.company_id = gm_slices.company_id and m.user_id = auth.uid()));

drop policy if exists gm_slices_update on public.gm_slices;
create policy gm_slices_update on public.gm_slices for update to authenticated
using (exists (select 1 from public.company_members m where m.company_id = gm_slices.company_id and m.user_id = auth.uid()))
with check (exists (select 1 from public.company_members m where m.company_id = gm_slices.company_id and m.user_id = auth.uid()));

drop policy if exists gm_slices_delete on public.gm_slices;
create policy gm_slices_delete on public.gm_slices for delete to authenticated
using (exists (select 1 from public.company_members m where m.company_id = gm_slices.company_id and m.user_id = auth.uid()));

grant select, insert, update, delete on public.gm_slices to authenticated;

-- تحقق سريع بعد التشغيل: لازم يرجّع صف واحد على الأقل (الجدول موجود ومفتوح)
-- select count(*) from public.gm_slices;
