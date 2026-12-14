-- Koordinator ULP membaca Lembur, BBM, serta Alat & Kendaraan hanya pada ULP
-- penugasannya. Hak perubahan BBM/Lembur tidak diberikan.
update public.authorization_roles
set menu_access=jsonb_set(
      jsonb_set(coalesce(menu_access,'{}'::jsonb),'{lembur}','"read"'::jsonb,true),
      '{bbm}','"read"'::jsonb,true
    ),
    revision=revision+1,
    updated_at=now()
where role_namespace='CONTRACT' and code='CUSTOM_KOORDINATOR_ULP';

insert into public.authorization_role_permissions(role_id,permission_id)
select r.id,p.id
from public.authorization_roles r
join public.authorization_permissions p on p.code in ('overtime.read','bbm.read','alat.read','alat.issue.verify')
where r.role_namespace='CONTRACT' and r.code='CUSTOM_KOORDINATOR_ULP'
on conflict do nothing;

-- Pertahankan menu wajib saat role khusus disimpan ulang melalui pengelola role.
create or replace function public.enforce_coordinator_required_menus()
returns trigger language plpgsql set search_path='' as $$
begin
  if new.role_namespace='CONTRACT' and new.code='CUSTOM_KOORDINATOR_ULP' then
    new.menu_access:=jsonb_set(
      jsonb_set(
        jsonb_set(coalesce(new.menu_access,'{}'::jsonb),'{alat_kendaraan}','"read"'::jsonb,true),
        '{lembur}','"read"'::jsonb,true
      ),
      '{bbm}','"read"'::jsonb,true
    );
  elsif new.role_namespace='CONTRACT' and new.code='CUSTOM_KOORDINATOR_AREA' then
    new.menu_access:=jsonb_set(
      jsonb_set(coalesce(new.menu_access,'{}'::jsonb),'{lembur}','"read"'::jsonb,true),
      '{bbm}','"read"'::jsonb,true
    );
  end if;
  return new;
end
$$;

drop trigger if exists trg_enforce_coordinator_required_menus on public.authorization_roles;
create trigger trg_enforce_coordinator_required_menus
before insert or update of menu_access on public.authorization_roles
for each row execute function public.enforce_coordinator_required_menus();
revoke all on function public.enforce_coordinator_required_menus() from public,anon,authenticated,service_role;

-- save_custom_role menghapus dan menyusun ulang permission; tambahkan kembali
-- permission wajib Koordinator ULP sebelum audit disimpan.
do $$
declare definition text;
declare marker text:=E'   insert into public.authorization_audit_events (';
declare addition text:=E'   if v_role.code = ''CUSTOM_KOORDINATOR_ULP'' and v_role.role_level = ''ULP'' then\n'
  || E'     insert into public.authorization_role_permissions(role_id,permission_id)\n'
  || E'     select v_role.id,id from public.authorization_permissions\n'
  || E'     where code in (''overtime.read'',''bbm.read'',''alat.read'',''alat.issue.verify'') on conflict do nothing;\n'
  || E'   end if;\n'
  || marker;
begin
  definition:=pg_get_functiondef(
    'public.save_custom_role(uuid,text,text,text,text,jsonb,integer)'::regprocedure
  );
  if position(marker in definition)=0 then
    raise exception 'Unexpected save_custom_role definition';
  end if;
  execute replace(definition,marker,addition);
end
$$;

create or replace function bbm_private.can_read_ulp(
  p_contract_id uuid,p_up3_id uuid,p_ulp_id uuid
) returns boolean
language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and exists (
    select 1
    from public.contract_memberships m
    where m.user_id=auth.uid()
      and m.contract_id=p_contract_id
      and m.operational_up3_id=p_up3_id
      and m.operational_unit_id=p_ulp_id
      and m.contract_role in ('ADMIN_ULP','CUSTOM_KOORDINATOR_ULP')
      and m.status='ACTIVE'
      and m.effective_from<=current_date
      and (m.effective_to is null or m.effective_to>current_date)
  );
$$;
revoke all on function bbm_private.can_read_ulp(uuid,uuid,uuid) from public,anon;

create or replace function bbm_private.can_access(
  p_vehicle uuid,p_write boolean default false
) returns boolean language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and exists (
    select 1
    from public.bbm_vehicles v
    where v.id=p_vehicle
      and (
        (p_write and bbm_private.can_manage_ulp(v.contract_id,v.up3_id,v.ulp_id))
        or (
          not p_write and (
            bbm_private.can_read_up3(v.contract_id,v.up3_id)
            or bbm_private.can_read_ulp(v.contract_id,v.up3_id,v.ulp_id)
          )
        )
      )
  );
$$;

-- Daftar penempatan memakai RPC yang sama dengan Admin ULP, tetapi tetap
-- hanya-baca karena RPC create/update/end masih memakai can_manage_ulp.
create or replace function public.bbm_list_vehicle_management(
  p_contract_id uuid,p_up3_id uuid,p_ulp_id uuid
)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  if not (
    bbm_private.can_manage_ulp(p_contract_id,p_up3_id,p_ulp_id)
    or bbm_private.can_read_up3(p_contract_id,p_up3_id)
    or bbm_private.can_read_ulp(p_contract_id,p_up3_id,p_ulp_id)
  ) then
    raise exception 'Tidak berwenang melihat kendaraan BBM ULP ini' using errcode='42501';
  end if;
  select jsonb_build_object(
    'vehicles',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',v.id,'template_id',v.template_id,'location_id',v.location_id,
        'label',v.label,'plate_display',v.plate_display,
        'effective_month',v.effective_month,'end_month',v.end_month,'revision',v.revision,
        'template_name',t.template_name,'location_name',ln.name,'location_type',l.type
      ) order by v.end_month nulls first,v.plate_display,v.effective_month)
      from public.bbm_vehicles v
      join public.ops_equipment_templates t on t.id=v.template_id
      left join public.locations l on l.id=v.location_id
      left join lateral (
        select h.name from public.location_name_history h
        where h.location_id=v.location_id and h.effective_from<=public.ops_business_today()
          and (h.effective_to is null or h.effective_to>public.ops_business_today())
        order by h.effective_from desc limit 1
      ) ln on true
      where v.contract_id=p_contract_id and v.up3_id=p_up3_id and v.ulp_id=p_ulp_id
    ),'[]'::jsonb),
    'templates',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',t.id,'name',t.template_name,
        'type',coalesce(nullif(btrim(t.vehicle_type_name),''),vt.name),
        'assignment',coalesce(nullif(btrim(t.assignment_name),''),a.name),
        'variant',t.vehicle_variant
      ) order by t.template_name)
      from public.ops_equipment_templates t
      left join public.ops_vehicle_types vt on vt.id=t.vehicle_type_id
      left join public.ops_vehicle_assignments a on a.id=t.assignment_id
      where t.contract_id=p_contract_id and t.up3_id=p_up3_id and t.status='Aktif'
    ),'[]'::jsonb),
    'locations',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',l.id,'name',ln.name,'type',l.type
      ) order by case when l.type='UNIT_OFFICE' then 0 else 1 end,l.sort_order,ln.name)
      from public.locations l
      join lateral (
        select h.name from public.location_name_history h
        where h.location_id=l.id and h.effective_from<=public.ops_business_today()
          and (h.effective_to is null or h.effective_to>public.ops_business_today())
        order by h.effective_from desc limit 1
      ) ln on true
      where l.contract_id=p_contract_id and l.up3_id=p_up3_id and l.unit_id=p_ulp_id
        and l.own_status='Aktif' and l.type in ('UNIT_OFFICE','KANTOR_JAGA')
    ),'[]'::jsonb)
  ) into result;
  return result;
end
$$;
revoke all on function public.bbm_list_vehicle_management(uuid,uuid,uuid) from public,anon;
grant execute on function public.bbm_list_vehicle_management(uuid,uuid,uuid) to authenticated;
