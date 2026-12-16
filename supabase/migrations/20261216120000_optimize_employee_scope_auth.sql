-- Pengecekan akses pegawai dipanggil RLS untuk setiap baris riwayat.
-- Versi lama memanggil beberapa fungsi bersarang berulang kali sehingga
-- permintaan riwayat pegawai (dan pemuatan Lembur) melewati statement timeout.
-- Versi ini menghitung scope dalam satu kueri set-based dengan aturan yang sama.

create or replace function public.auth_can_access_operational_scope(
  p_contract_id uuid,
  p_up3_id uuid,
  p_unit_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and (
    exists (
      select 1
      from public.contract_memberships cm
      join public.contracts c
        on c.id = cm.contract_id
       and c.status = 'active'
      join public.contract_up3_scopes cus
        on cus.contract_id = cm.contract_id
       and cus.up3_id = cm.operational_up3_id
       and cus.status = 'Aktif'
      where cm.user_id = auth.uid()
        and cm.status = 'ACTIVE'
        and cm.effective_from <= current_date
        and (cm.effective_to is null or cm.effective_to > current_date)
        and cm.contract_id = p_contract_id
        and cm.operational_up3_id = p_up3_id
        and (
          (cm.contract_role = 'ADMIN_ULP' and cm.operational_unit_id = p_unit_id)
          or (
            cm.contract_role = 'ADMIN_UP3'
            and (
              p_unit_id = cm.operational_up3_id
              or exists (
                select 1
                from public.organization_units ou
                where ou.id = p_unit_id
                  and ou.type = 'ULP'
                  and ou.parent_id = cm.operational_up3_id
              )
            )
          )
        )
    )
    or public.auth_has_management_operational_scope(p_contract_id, p_up3_id, p_unit_id)
    or exists (
      select 1
      from public.contract_memberships cm
      join public.authorization_roles r
        on r.code = cm.contract_role
       and r.role_namespace = 'CONTRACT'
       and r.is_custom
       and r.is_active
      join public.authorization_role_permissions rp
        on rp.role_id = r.id
      join public.authorization_permissions p
        on p.id = rp.permission_id
      where cm.user_id = auth.uid()
        and cm.status = 'ACTIVE'
        and cm.effective_from <= current_date
        and (cm.effective_to is null or cm.effective_to > current_date)
        and cm.contract_id = p_contract_id
        and cm.operational_up3_id = p_up3_id
        and p.code in ('sla.read', 'variable_cost.read', 'overtime.read', 'alat.read')
        and (
          (r.role_level = 'UP3' and cm.operational_unit_id is null)
          or (
            r.role_level = 'ULP'
            and (p_unit_id is null or cm.operational_unit_id = p_unit_id)
          )
        )
    )
  );
$$;

create or replace function public.auth_can_read_employee(p_employee_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.employee_unit_history euh
    where euh.employee_id = p_employee_id
      and euh.effective_from <= current_date
      and (euh.effective_to is null or euh.effective_to > current_date)
      and public.auth_can_access_operational_scope(
        euh.contract_id,
        euh.up3_id,
        euh.unit_id
      )
  );
$$;
