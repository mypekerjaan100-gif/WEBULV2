-- Alur penggantian alat:
-- K3 lapor -> Koordinator ULP verifikasi -> Koordinator Area setujui dan
-- serahkan -> Koordinator ULP terima dan serahkan ke K3 -> K3 konfirmasi.

insert into public.authorization_permissions(code,description)
values('alat.issue.area','Approve and hand over replacement tools within assigned UP3')
on conflict(code) do update set description=excluded.description;

insert into public.authorization_role_permissions(role_id,permission_id)
select r.id,p.id
from public.authorization_roles r
join public.authorization_permissions p on p.code='alat.issue.area'
where r.role_namespace='CONTRACT' and r.code='CUSTOM_KOORDINATOR_AREA'
on conflict do nothing;

-- Simpan ulang role tidak boleh menghapus izin khusus Koordinator Area.
do $$
declare definition text;
declare marker text := E'   insert into public.authorization_audit_events (';
declare addition text := E'   if v_role.code = ''CUSTOM_KOORDINATOR_AREA''\n'
  || E'     and v_role.role_level = ''UP3''\n'
  || E'     and v_role.menu_access ->> ''alat_kendaraan'' in (''read'', ''edit'', ''verify'') then\n'
  || E'     insert into public.authorization_role_permissions(role_id,permission_id)\n'
  || E'     select v_role.id,id from public.authorization_permissions where code=''alat.issue.area'' on conflict do nothing;\n'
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

alter table public.ops_tool_issues
  add column if not exists damage_verified_at timestamptz,
  add column if not exists damage_verified_by uuid references auth.users(id),
  add column if not exists damage_verification_note text,
  add column if not exists area_approved_at timestamptz,
  add column if not exists area_approved_by uuid references auth.users(id),
  add column if not exists area_approval_note text,
  add column if not exists area_handed_over_at timestamptz,
  add column if not exists area_handed_over_by uuid references auth.users(id),
  add column if not exists area_handover_note text,
  add column if not exists area_handover_photo_paths jsonb,
  add column if not exists ulp_received_at timestamptz,
  add column if not exists ulp_received_by uuid references auth.users(id),
  add column if not exists ulp_receipt_note text,
  add column if not exists ulp_handed_over_at timestamptz,
  add column if not exists ulp_handed_over_by uuid references auth.users(id),
  add column if not exists ulp_handover_note text,
  add column if not exists ulp_handover_photo_paths jsonb;

alter table public.ops_tool_issues
  add constraint tool_issue_workflow_notes check (
    length(coalesce(damage_verification_note,''))<=2000
    and length(coalesce(area_approval_note,''))<=2000
    and length(coalesce(area_handover_note,''))<=2000
    and length(coalesce(ulp_receipt_note,''))<=2000
    and length(coalesce(ulp_handover_note,''))<=2000
  ),
  add constraint tool_issue_area_photos check (
    area_handover_photo_paths is null or (
      jsonb_typeof(area_handover_photo_paths)='array'
      and jsonb_array_length(area_handover_photo_paths) between 1 and 5
    )
  ),
  add constraint tool_issue_ulp_photos check (
    ulp_handover_photo_paths is null or (
      jsonb_typeof(ulp_handover_photo_paths)='array'
      and jsonb_array_length(ulp_handover_photo_paths) between 1 and 5
    )
  ),
  add constraint tool_issue_workflow_sequence check (
    (damage_verified_at is null or damage_verified_by is not null)
    and (area_approved_at is null or (damage_verified_at is not null and area_approved_by is not null))
    and (area_handed_over_at is null or (
      area_approved_at is not null and area_handed_over_by is not null
      and area_handover_photo_paths is not null
    ))
    and (ulp_received_at is null or (area_handed_over_at is not null and ulp_received_by is not null))
    and (ulp_handed_over_at is null or (
      ulp_received_at is not null and ulp_handed_over_by is not null
      and ulp_handover_photo_paths is not null
    ))
    and (resolved_at is null or status='RESOLVED')
  );

create or replace function public.ops_tool_can_area_issue_scope(
  p_contract_id uuid,p_up3_id uuid
) returns boolean
language sql stable security definer set search_path='' as $$
  select public.auth_custom_has_permission(
    p_contract_id,p_up3_id,null,'alat.issue.area'
  );
$$;
revoke all on function public.ops_tool_can_area_issue_scope(uuid,uuid)
  from public,anon,authenticated,service_role;

create or replace function public.ops_tool_can_view_issue_scope(
  p_contract_id uuid,p_up3_id uuid,p_ulp_id uuid
) returns boolean
language sql stable security definer set search_path='' as $$
  select public.ops_tool_can_area_issue_scope(p_contract_id,p_up3_id)
  or exists (
    select 1
    from public.contract_memberships cm
    join public.authorization_roles r
      on r.code=cm.contract_role and r.role_namespace='CONTRACT'
      and r.is_custom and r.is_active and r.role_level='ULP'
    join public.authorization_role_permissions rp on rp.role_id=r.id
    join public.authorization_permissions p on p.id=rp.permission_id
    where cm.user_id=auth.uid() and cm.status='ACTIVE'
      and cm.effective_from<=current_date
      and (cm.effective_to is null or current_date<cm.effective_to)
      and cm.contract_id=p_contract_id and cm.operational_up3_id=p_up3_id
      and cm.operational_unit_id=p_ulp_id
      and r.code in ('CUSTOM_K3','CUSTOM_KOORDINATOR_ULP')
      and p.code='alat.read'
  );
$$;

create or replace function public.ops_tool_can_upload_evidence_object(p_name text)
returns boolean
language sql stable security definer set search_path='' as $$
  select coalesce((
    select public.ops_tool_can_inspect_scope(p.contract_id,p.up3_id,p.ulp_id)
      or public.ops_tool_can_resolve_scope(p.contract_id,p.up3_id,p.ulp_id)
      or public.ops_tool_can_verify_issue_scope(p.contract_id,p.up3_id,p.ulp_id)
      or public.ops_tool_can_area_issue_scope(p.contract_id,p.up3_id)
    from public.ops_tool_evidence_parts(p_name) p
    limit 1
  ),false);
$$;

create or replace function public.ops_tool_issues_guard()
returns trigger
language plpgsql security definer set search_path='' as $$
declare allowed text[];
begin
  if tg_op='DELETE' then raise exception 'Tool issues cannot be deleted'; end if;
  if old.status<>'OPEN' then raise exception 'Closed issues are immutable'; end if;

  if new.status='RESOLVED' then
    if old.ulp_handed_over_at is null then
      raise exception 'Menunggu Koordinator ULP menyerahkan alat pengganti ke K3';
    end if;
    if not public.ops_tool_can_resolve_scope(old.contract_id,old.up3_id,old.ulp_id) then
      raise exception 'Hanya K3 yang dapat mengonfirmasi penerimaan akhir' using errcode='42501';
    end if;
    if new.resolved_at<old.ulp_handed_over_at then
      raise exception 'Konfirmasi K3 tidak boleh sebelum penyerahan Koordinator ULP';
    end if;
    allowed:=array['status','resolved_at','resolved_by','resolution_note','handover_photo_paths',
      'replacement_asset_id','age_at_failure_months','standard_life_months',
      'damaged_before_life','revision','updated_at'];
  elsif old.damage_verified_at is null and new.damage_verified_at is not null then
    if not public.ops_tool_can_verify_issue_scope(old.contract_id,old.up3_id,old.ulp_id)
      or new.damage_verified_by is distinct from auth.uid() then
      raise exception 'Hanya Koordinator ULP yang dapat memverifikasi kerusakan' using errcode='42501';
    end if;
    allowed:=array['damage_verified_at','damage_verified_by','damage_verification_note','revision','updated_at'];
  elsif old.area_approved_at is null and new.area_approved_at is not null then
    if old.damage_verified_at is null
      or not public.ops_tool_can_area_issue_scope(old.contract_id,old.up3_id)
      or new.area_approved_by is distinct from auth.uid() then
      raise exception 'Hanya Koordinator Area yang dapat menyetujui penggantian' using errcode='42501';
    end if;
    allowed:=array['area_approved_at','area_approved_by','area_approval_note','revision','updated_at'];
  elsif old.area_handed_over_at is null and new.area_handed_over_at is not null then
    if old.area_approved_at is null
      or not public.ops_tool_can_area_issue_scope(old.contract_id,old.up3_id)
      or new.area_handed_over_by is distinct from auth.uid() then
      raise exception 'Hanya Koordinator Area yang dapat menyerahkan alat pengganti' using errcode='42501';
    end if;
    allowed:=array['area_handed_over_at','area_handed_over_by','area_handover_note',
      'area_handover_photo_paths','revision','updated_at'];
  elsif old.ulp_received_at is null and new.ulp_received_at is not null then
    if old.area_handed_over_at is null
      or not public.ops_tool_can_verify_issue_scope(old.contract_id,old.up3_id,old.ulp_id)
      or new.ulp_received_by is distinct from auth.uid() then
      raise exception 'Hanya Koordinator ULP yang dapat mengonfirmasi penerimaan' using errcode='42501';
    end if;
    allowed:=array['ulp_received_at','ulp_received_by','ulp_receipt_note','revision','updated_at'];
  elsif old.ulp_handed_over_at is null and new.ulp_handed_over_at is not null then
    if old.ulp_received_at is null
      or not public.ops_tool_can_verify_issue_scope(old.contract_id,old.up3_id,old.ulp_id)
      or new.ulp_handed_over_by is distinct from auth.uid() then
      raise exception 'Hanya Koordinator ULP yang dapat menyerahkan alat ke K3' using errcode='42501';
    end if;
    allowed:=array['ulp_handed_over_at','ulp_handed_over_by','ulp_handover_note',
      'ulp_handover_photo_paths','revision','updated_at'];
  else
    raise exception 'Tahap alur issue tidak valid';
  end if;

  if (to_jsonb(new)-allowed) is distinct from (to_jsonb(old)-allowed) then
    raise exception 'Perubahan issue di luar tahap yang diizinkan';
  end if;
  new.revision:=old.revision+1;
  new.updated_at:=now();
  return new;
end
$$;

create or replace function public.ops_advance_tool_issue(
  p_issue_id uuid,p_action text,p_occurred_at timestamptz,p_note text,
  p_photo_paths jsonb,p_expected_revision integer
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  i public.ops_tool_issues;
  action text:=upper(btrim(coalesce(p_action,'')));
  note text:=btrim(coalesce(p_note,''));
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select * into i from public.ops_tool_issues where id=p_issue_id for update;
  if not found or i.status<>'OPEN' then raise exception 'Issue tidak ditemukan atau sudah selesai'; end if;
  if i.revision is distinct from p_expected_revision then
    raise exception 'Issue berubah; muat ulang' using errcode='40001';
  end if;
  if p_occurred_at is null or not isfinite(p_occurred_at)
    or p_occurred_at>now() or p_occurred_at<i.opened_at then
    raise exception 'Waktu tahap tidak valid';
  end if;
  if length(note)>2000 then raise exception 'Catatan maksimal 2000 karakter'; end if;

  if action='VERIFY_DAMAGE' then
    if i.damage_verified_at is not null then raise exception 'Kerusakan sudah diverifikasi'; end if;
    update public.ops_tool_issues set
      damage_verified_at=p_occurred_at,damage_verified_by=auth.uid(),
      damage_verification_note=note
    where id=i.id returning * into i;
  elsif action='AREA_APPROVE' then
    if i.damage_verified_at is null or i.area_approved_at is not null then
      raise exception 'Issue belum siap disetujui atau sudah disetujui';
    end if;
    if p_occurred_at<i.damage_verified_at then
      raise exception 'Persetujuan tidak boleh sebelum verifikasi kerusakan';
    end if;
    update public.ops_tool_issues set
      area_approved_at=p_occurred_at,area_approved_by=auth.uid(),area_approval_note=note
    where id=i.id returning * into i;
  elsif action='AREA_HANDOVER' then
    if i.area_approved_at is null or i.area_handed_over_at is not null
      or p_occurred_at<i.area_approved_at then raise exception 'Tahap penyerahan Area tidak valid'; end if;
    perform public.ops_tool_validate_photo_paths(i.contract_id,i.up3_id,i.ulp_id,p_photo_paths);
    update public.ops_tool_issues set
      area_handed_over_at=p_occurred_at,area_handed_over_by=auth.uid(),
      area_handover_note=note,area_handover_photo_paths=p_photo_paths
    where id=i.id returning * into i;
  elsif action='ULP_RECEIVE' then
    if i.area_handed_over_at is null or i.ulp_received_at is not null
      or p_occurred_at<i.area_handed_over_at then raise exception 'Tahap penerimaan ULP tidak valid'; end if;
    update public.ops_tool_issues set
      ulp_received_at=p_occurred_at,ulp_received_by=auth.uid(),ulp_receipt_note=note
    where id=i.id returning * into i;
  elsif action='ULP_HANDOVER' then
    if i.ulp_received_at is null or i.ulp_handed_over_at is not null
      or p_occurred_at<i.ulp_received_at then raise exception 'Tahap penyerahan ke K3 tidak valid'; end if;
    perform public.ops_tool_validate_photo_paths(i.contract_id,i.up3_id,i.ulp_id,p_photo_paths);
    update public.ops_tool_issues set
      ulp_handed_over_at=p_occurred_at,ulp_handed_over_by=auth.uid(),
      ulp_handover_note=note,ulp_handover_photo_paths=p_photo_paths
    where id=i.id returning * into i;
  else
    raise exception 'Aksi alur issue tidak dikenal';
  end if;
  return to_jsonb(i);
end
$$;

create or replace function public.ops_list_open_tool_issues(
  p_contract_id uuid,p_up3_id uuid
) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb; area_access boolean;
begin
  area_access:=public.ops_tool_can_area_issue_scope(p_contract_id,p_up3_id);
  if auth.uid() is null
    or not (area_access or public.ops_tool_can_verify_issue_scope(p_contract_id,p_up3_id,null)) then
    raise exception 'Tidak berwenang melihat issue alat pada scope ini' using errcode='42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',i.id,'asset_id',i.asset_id,'slot_id',i.slot_id,'ulp_id',i.ulp_id,
    'vehicle_label',s.label,'plate_display',s.plate_display,
    'equipment_code',a.equipment_code,'equipment_name',a.equipment_name,
    'opened_at',i.opened_at,'note',i.note,'revision',i.revision,
    'damage_photo_paths',inspection.photo_paths,
    'damage_verified_at',i.damage_verified_at,'damage_verification_note',i.damage_verification_note,
    'damage_verified_by_name',dv.display_name,
    'area_approved_at',i.area_approved_at,'area_approval_note',i.area_approval_note,
    'area_approved_by_name',aa.display_name,
    'area_handed_over_at',i.area_handed_over_at,'area_handover_note',i.area_handover_note,
    'area_handover_photo_paths',i.area_handover_photo_paths,'area_handed_over_by_name',ah.display_name,
    'ulp_received_at',i.ulp_received_at,'ulp_receipt_note',i.ulp_receipt_note,
    'ulp_received_by_name',ur.display_name,
    'ulp_handed_over_at',i.ulp_handed_over_at,'ulp_handover_note',i.ulp_handover_note,
    'ulp_handover_photo_paths',i.ulp_handover_photo_paths,'ulp_handed_over_by_name',uh.display_name
  ) order by i.opened_at,i.id),'[]'::jsonb) into result
  from public.ops_tool_issues i
  join public.ops_tool_assets a on a.id=i.asset_id
  join public.ops_tool_inspections inspection on inspection.id=i.inspection_id
  join public.ops_prescribed_vehicles s on s.id=i.slot_id
  left join public.profiles dv on dv.id=i.damage_verified_by
  left join public.profiles aa on aa.id=i.area_approved_by
  left join public.profiles ah on ah.id=i.area_handed_over_by
  left join public.profiles ur on ur.id=i.ulp_received_by
  left join public.profiles uh on uh.id=i.ulp_handed_over_by
  where i.contract_id=p_contract_id and i.up3_id=p_up3_id and i.status='OPEN'
    and (area_access or public.ops_tool_can_verify_issue_scope(i.contract_id,i.up3_id,i.ulp_id));
  return result;
end
$$;

-- Tambahkan metadata tahap ke bundle unit K3/Koordinator tanpa mengubah bentuk
-- data kendaraan dan riwayat yang sudah digunakan UI.
create or replace function public.ops_get_tool_issue_workflow(p_issue_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce((
    select to_jsonb(i)-array[
      'contract_id','up3_id','ulp_id','slot_id','equipment_id','inspection_id',
      'created_at','updated_at'
    ]
    from public.ops_tool_issues i
    where i.id=p_issue_id
      and public.ops_tool_can_view_issue_scope(i.contract_id,i.up3_id,i.ulp_id)
  ),'{}'::jsonb);
$$;
revoke all on function public.ops_get_tool_issue_workflow(uuid) from public,anon;
grant execute on function public.ops_get_tool_issue_workflow(uuid) to authenticated;

-- K3 hanya boleh menutup setelah penyerahan Koordinator ULP.
create or replace function public.ops_resolve_tool_issue(
  p_issue_id uuid,p_resolved_at timestamptz,p_note text,
  p_photo_paths jsonb,p_expected_revision integer
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  i public.ops_tool_issues;
  a public.ops_tool_assets;
  replacement public.ops_tool_assets;
  note text:=btrim(coalesce(p_note,''));
  age integer;
  life integer;
  before_life boolean;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select * into i from public.ops_tool_issues where id=p_issue_id for update;
  if not found or i.status<>'OPEN' then raise exception 'Issue tidak ditemukan atau sudah selesai'; end if;
  if i.revision is distinct from p_expected_revision then raise exception 'Issue berubah; muat ulang' using errcode='40001'; end if;
  if not public.ops_tool_can_resolve_scope(i.contract_id,i.up3_id,i.ulp_id) then
    raise exception 'Hanya K3 pada ULP ini yang dapat mengonfirmasi penerimaan' using errcode='42501';
  end if;
  if i.ulp_handed_over_at is null then
    raise exception 'Menunggu Koordinator ULP menyerahkan alat pengganti ke K3';
  end if;
  if p_resolved_at is null or p_resolved_at>now() or p_resolved_at<i.ulp_handed_over_at then
    raise exception 'Waktu konfirmasi penerimaan tidak valid';
  end if;
  if length(note)>2000 then raise exception 'Catatan maksimal 2000 karakter'; end if;
  perform public.ops_tool_validate_photo_paths(i.contract_id,i.up3_id,i.ulp_id,p_photo_paths);
  select * into a from public.ops_tool_assets where id=i.asset_id for update;
  if not found or a.status<>'ACTIVE' then raise exception 'Alat yang rusak sudah tidak aktif'; end if;
  age:=i.age_at_failure_months;
  life:=coalesce(a.useful_life_months,i.standard_life_months);
  before_life:=case when age is null or life is null then null else age<life end;
  update public.ops_tool_assets set status='REPLACED',replaced_at=p_resolved_at,replaced_by=auth.uid()
    where id=a.id;
  insert into public.ops_tool_assets(
    contract_id,up3_id,ulp_id,slot_id,equipment_id,equipment_code,equipment_name,
    equipment_category,equipment_unit,specification,asset_sequence,useful_life_months,
    status,commissioned_at,commissioned_by,created_by,updated_by
  ) values(
    a.contract_id,a.up3_id,a.ulp_id,a.slot_id,a.equipment_id,a.equipment_code,a.equipment_name,
    a.equipment_category,a.equipment_unit,a.specification,a.asset_sequence,life,
    'ACTIVE',p_resolved_at,auth.uid(),auth.uid(),auth.uid()
  ) returning * into replacement;
  update public.ops_tool_issues set
    status='RESOLVED',resolved_at=p_resolved_at,resolved_by=auth.uid(),
    resolution_note=note,handover_photo_paths=p_photo_paths,replacement_asset_id=replacement.id,
    age_at_failure_months=age,standard_life_months=life,damaged_before_life=before_life
  where id=i.id returning * into i;
  return jsonb_build_object('issue',to_jsonb(i),'replacement_asset',to_jsonb(replacement));
end
$$;

revoke all on function public.ops_advance_tool_issue(uuid,text,timestamptz,text,jsonb,integer) from public,anon;
grant execute on function public.ops_advance_tool_issue(uuid,text,timestamptz,text,jsonb,integer) to authenticated;
revoke all on function public.ops_list_open_tool_issues(uuid,uuid) from public,anon;
grant execute on function public.ops_list_open_tool_issues(uuid,uuid) to authenticated;
revoke all on function public.ops_resolve_tool_issue(uuid,timestamptz,text,jsonb,integer) from public,anon;
grant execute on function public.ops_resolve_tool_issue(uuid,timestamptz,text,jsonb,integer) to authenticated;
