-- Ringkasan halaman awal Alat & Kendaraan kini membawa jumlah cakupan
-- inspeksi alat per ULP untuk periode yang dipilih, bersumber dari
-- inspection_summary laporan kondisi bulanan yang sama.

create or replace function public.ops_list_vehicle_condition_overview(
  p_contract_id uuid,
  p_up3_id uuid,
  p_period_month date
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_unit record;
  v_bundle jsonb;
  v_result jsonb := '[]';
  v_missing integer;
  v_filled integer;
  v_failed integer;
  v_inspection_total integer;
  v_inspection_inspected integer;
  v_inspection_uninspected integer;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if not (public.auth_custom_has_permission(p_contract_id,p_up3_id,null,'alat.read') and exists (
    select 1 from public.contract_memberships cm join public.authorization_roles r on r.code=cm.contract_role and r.role_namespace='CONTRACT'
    where cm.user_id=auth.uid() and cm.contract_id=p_contract_id and cm.operational_up3_id=p_up3_id
      and cm.operational_unit_id is null and cm.status='ACTIVE' and r.is_custom and r.role_level='UP3'
  )) then perform public.ops_prescribed_assert_scope(p_contract_id,p_up3_id,null); end if;
  for v_unit in select id from public.organization_units where type='ULP' and parent_id=p_up3_id order by sort_order,legacy_key,id loop
    v_bundle := public.ops_get_vehicle_condition_report(p_contract_id,p_up3_id,v_unit.id,p_period_month);
    select count(*) into v_missing from jsonb_array_elements(v_bundle->'vehicles') v where nullif(v->>'plate_display','') is null;
    select count(*) filter(where i->>'status' in ('compliant','non_compliant')),
      count(*) filter(where i->>'status'='non_compliant') into v_filled,v_failed from jsonb_array_elements(v_bundle->'items') i;
    select coalesce(sum((x->>'total')::integer),0),
      coalesce(sum((x->>'inspected')::integer),0),
      coalesce(sum((x->>'uninspected')::integer),0)
    into v_inspection_total,v_inspection_inspected,v_inspection_uninspected
    from jsonb_array_elements(coalesce(v_bundle->'inspection_summary','[]'::jsonb)) x;
    v_result := v_result || jsonb_build_array(jsonb_build_object(
      'ulp_id',v_unit.id,
      'vehicle_count',jsonb_array_length(v_bundle->'vehicles'),
      'missing_plates',v_missing,
      'items_count',jsonb_array_length(v_bundle->'items'),
      'filled_count',v_filled,
      'failed_count',v_failed,
      'inspection_total',v_inspection_total,
      'inspection_inspected',v_inspection_inspected,
      'inspection_uninspected',v_inspection_uninspected,
      'report_status',v_bundle->>'effective_status',
      'updated_at',v_bundle->'report'->'updated_at'
    ));
  end loop;
  return v_result;
end;
$$;

revoke all on function public.ops_list_vehicle_condition_overview(uuid, uuid, date) from public, anon;
grant execute on function public.ops_list_vehicle_condition_overview(uuid, uuid, date) to authenticated;
