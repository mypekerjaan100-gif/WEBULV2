-- Koordinator Area memonitor seluruh lembur pada UP3 penugasannya tanpa
-- memperoleh izin membuat, mengubah, menyetujui, atau menghapus data.
update public.authorization_roles
set menu_access=jsonb_set(coalesce(menu_access,'{}'::jsonb),'{lembur}','"read"'::jsonb,true),
    revision=revision+1,
    updated_at=now()
where role_namespace='CONTRACT' and code='CUSTOM_KOORDINATOR_AREA';

insert into public.authorization_role_permissions(role_id,permission_id)
select r.id,p.id
from public.authorization_roles r
join public.authorization_permissions p on p.code='overtime.read'
where r.role_namespace='CONTRACT' and r.code='CUSTOM_KOORDINATOR_AREA'
on conflict do nothing;

-- Dukungan role custom level UP3. Role ULP mempertahankan perilaku lama,
-- sedangkan role UP3 dapat membaca setiap ULP hanya di UP3 penugasannya.
create or replace function public.auth_custom_has_permission(
  p_contract_id uuid,
  p_up3_id uuid,
  p_unit_id uuid,
  p_permission text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.contract_memberships cm
    join public.authorization_roles r
      on r.code=cm.contract_role
      and r.role_namespace='CONTRACT'
      and r.is_custom and r.is_active
    join public.authorization_role_permissions rp on rp.role_id=r.id
    join public.authorization_permissions p on p.id=rp.permission_id
    where cm.user_id=auth.uid()
      and cm.status='ACTIVE'
      and cm.effective_from<=current_date
      and (cm.effective_to is null or current_date<cm.effective_to)
      and cm.contract_id=p_contract_id
      and cm.operational_up3_id=p_up3_id
      and (
        (r.role_level='UP3' and cm.operational_unit_id is null)
        or (
          r.role_level='ULP'
          and (p_unit_id is null or cm.operational_unit_id=p_unit_id)
        )
      )
      and p.code=p_permission
  );
$$;
