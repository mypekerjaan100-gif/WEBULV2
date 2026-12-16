-- Pemantauan inspeksi per rentang tanggal tetap di dalam bulan (WIB):
-- 1–7, 8–14, 15–21, 22–28, dan 29–akhir bulan.
-- Inspeksi tanggal 30 November tidak akan masuk ke rentang Desember.
-- Data inspeksi dan rekap bulanan tidak diubah; serah terima alat pengganti
-- tetap ditampilkan sebagai bukti terpisah dan tidak menggantikan inspeksi.
-- Fungsi pekan sebelumnya dibiarkan agar sesi lama tetap dapat memuat data.

create or replace function public.ops_get_inspection_range_ulp(
  p_contract_id uuid,
  p_up3_id uuid,
  p_ulp_id uuid,
  p_range_start date
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_start timestamptz;
  v_end timestamptz;
  v_range_end date;
  v_vehicles jsonb;
  v_tool_total integer;
  v_tool_inspected integer;
  v_vehicle_total integer;
  v_vehicle_inspected integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_ulp_id is null or p_range_start is null then
    raise exception 'ULP dan rentang tanggal wajib diisi';
  end if;
  if extract(day from p_range_start) not in (1, 8, 15, 22, 29) then
    raise exception 'Rentang tanggal harus dimulai tanggal 1, 8, 15, 22, atau 29' using errcode = '22023';
  end if;
  if not public.ops_tool_can_read_scope(p_contract_id, p_up3_id, p_ulp_id) then
    raise exception 'Tidak berwenang melihat inspeksi pada ULP ini' using errcode = '42501';
  end if;
  perform public.ops_prescribed_assert_scope(p_contract_id, p_up3_id, p_ulp_id);

  v_range_end := least(p_range_start + 6, (date_trunc('month', p_range_start) + interval '1 month')::date - 1);
  v_start := p_range_start::timestamp at time zone 'Asia/Pontianak';
  v_end := (v_range_end + 1)::timestamp at time zone 'Asia/Pontianak';

  with active_assets as (
    select a.id, a.slot_id,
      exists (
        select 1 from public.ops_tool_inspections i
        where i.asset_id = a.id
          and i.inspected_at >= v_start
          and i.inspected_at < v_end
      ) as inspected
    from public.ops_tool_assets a
    where a.contract_id = p_contract_id
      and a.up3_id = p_up3_id
      and a.ulp_id = p_ulp_id
      and (a.commissioned_at is null or a.commissioned_at < v_end)
      and (a.replaced_at is null or a.replaced_at >= v_start)
  ),
  vehicle_rows as (
    select s.id, s.label, s.plate_display,
      (select count(*) from active_assets aa where aa.slot_id = s.id)::integer as tool_total,
      (select count(*) from active_assets aa where aa.slot_id = s.id and aa.inspected)::integer as tool_inspected,
      exists (
        select 1 from public.ops_vehicle_inspections vi
        where vi.slot_id = s.id
          and vi.inspected_at >= v_start
          and vi.inspected_at < v_end
      ) as vehicle_inspected,
      (
        select jsonb_build_object(
          'slot_id', vi.slot_id,
          'period_month', vi.period_month,
          'inspected_at', vi.inspected_at,
          'condition', vi.condition,
          'note', vi.note,
          'photo_paths', vi.photo_paths,
          'inspected_by', vi.inspected_by,
          'inspected_by_name', p.display_name
        )
        from public.ops_vehicle_inspections vi
        left join public.profiles p on p.id = vi.inspected_by
        where vi.slot_id = s.id
          and vi.inspected_at >= v_start
          and vi.inspected_at < v_end
        order by vi.inspected_at desc, vi.created_at desc, vi.id desc
        limit 1
      ) as vehicle_inspection
    from public.ops_prescribed_vehicles s
    where s.contract_id = p_contract_id
      and s.up3_id = p_up3_id
      and s.ulp_id = p_ulp_id
      and s.effective_month <= v_range_end
      and (s.end_month is null or s.end_month > p_range_start)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'vehicle_id', vr.id,
      'label', vr.label,
      'plate_display', vr.plate_display,
      'tool_total', vr.tool_total,
      'tool_inspected', vr.tool_inspected,
      'tool_uninspected', vr.tool_total - vr.tool_inspected,
      'vehicle_inspected', vr.vehicle_inspected,
      'vehicle_inspection', vr.vehicle_inspection
    ) order by vr.label, vr.id), '[]'::jsonb),
    coalesce(sum(vr.tool_total), 0),
    coalesce(sum(vr.tool_inspected), 0),
    count(*),
    count(*) filter (where vr.vehicle_inspected)
  into v_vehicles, v_tool_total, v_tool_inspected, v_vehicle_total, v_vehicle_inspected
  from vehicle_rows vr;

  return jsonb_build_object(
    'ulp_id', p_ulp_id,
    'range_start', p_range_start,
    'range_end', v_range_end,
    'tool_total', v_tool_total,
    'tool_inspected', v_tool_inspected,
    'tool_uninspected', v_tool_total - v_tool_inspected,
    'vehicle_total', v_vehicle_total,
    'vehicle_inspected', v_vehicle_inspected,
    'vehicle_uninspected', v_vehicle_total - v_vehicle_inspected,
    'vehicles', v_vehicles
  );
end
$$;

create or replace function public.ops_get_inspection_range_overview(
  p_contract_id uuid,
  p_up3_id uuid,
  p_range_start date
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_unit record;
  v_result jsonb := '[]';
  v_item jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_range_start is null or extract(day from p_range_start) not in (1, 8, 15, 22, 29) then
    raise exception 'Rentang tanggal harus dimulai tanggal 1, 8, 15, 22, atau 29' using errcode = '22023';
  end if;
  if not (public.auth_custom_has_permission(p_contract_id, p_up3_id, null, 'alat.read') and exists (
    select 1
    from public.contract_memberships cm
    join public.authorization_roles r on r.code = cm.contract_role and r.role_namespace = 'CONTRACT'
    where cm.user_id = auth.uid()
      and cm.contract_id = p_contract_id
      and cm.operational_up3_id = p_up3_id
      and cm.operational_unit_id is null
      and cm.status = 'ACTIVE'
      and r.is_custom
      and r.role_level = 'UP3'
  )) then
    perform public.ops_prescribed_assert_scope(p_contract_id, p_up3_id, null);
  end if;

  for v_unit in
    select id from public.organization_units
    where type = 'ULP' and parent_id = p_up3_id
    order by sort_order, legacy_key, id
  loop
    v_item := public.ops_get_inspection_range_ulp(p_contract_id, p_up3_id, v_unit.id, p_range_start);
    v_result := v_result || jsonb_build_array(v_item - 'vehicles');
  end loop;
  return v_result;
end
$$;

create or replace function public.ops_get_tool_inspection_range_coverage(
  p_contract_id uuid,
  p_up3_id uuid,
  p_ulp_id uuid,
  p_range_start date
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_start timestamptz;
  v_end timestamptz;
  v_range_end date;
  v_rows jsonb;
  v_can_view_issues boolean;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_ulp_id is null or p_range_start is null then
    raise exception 'ULP dan rentang tanggal wajib diisi';
  end if;
  if extract(day from p_range_start) not in (1, 8, 15, 22, 29) then
    raise exception 'Rentang tanggal harus dimulai tanggal 1, 8, 15, 22, atau 29' using errcode = '22023';
  end if;
  if not public.ops_tool_can_read_scope(p_contract_id, p_up3_id, p_ulp_id) then
    raise exception 'Tidak berwenang melihat alat pada ULP ini' using errcode = '42501';
  end if;
  perform public.ops_prescribed_assert_scope(p_contract_id, p_up3_id, p_ulp_id);

  v_range_end := least(p_range_start + 6, (date_trunc('month', p_range_start) + interval '1 month')::date - 1);
  v_start := p_range_start::timestamp at time zone 'Asia/Pontianak';
  v_end := (v_range_end + 1)::timestamp at time zone 'Asia/Pontianak';
  v_can_view_issues := public.ops_tool_can_view_issue_scope(p_contract_id, p_up3_id, p_ulp_id);

  select coalesce(jsonb_agg(jsonb_build_object(
    'asset_id', a.id,
    'present', (
      (a.commissioned_at is null or a.commissioned_at < v_end)
      and (a.replaced_at is null or a.replaced_at >= v_start)
    ),
    'inspected_in_period', exists (
      select 1 from public.ops_tool_inspections i
      where i.asset_id = a.id
        and i.inspected_at >= v_start
        and i.inspected_at < v_end
    ),
    'handed_over_in_period', exists (
      select 1 from public.ops_tool_issues h
      where h.replacement_asset_id = a.id
        and h.status = 'RESOLVED'
        and h.resolved_at >= v_start
        and h.resolved_at < v_end
    ),
    'last_inspection_at', (
      select max(i.inspected_at) from public.ops_tool_inspections i
      where i.asset_id = a.id
        and i.inspected_at >= v_start
        and i.inspected_at < v_end
    ),
    'last_handover_at', (
      select max(h.resolved_at) from public.ops_tool_issues h
      where h.replacement_asset_id = a.id
        and h.status = 'RESOLVED'
        and h.resolved_at >= v_start
        and h.resolved_at < v_end
    ),
    'inspection', (
      select jsonb_build_object(
        'id', i.id,
        'inspected_at', i.inspected_at,
        'condition', i.condition,
        'note', i.note,
        'photo_paths', i.photo_paths,
        'inspected_by_name', p.display_name
      )
      from public.ops_tool_inspections i
      left join public.profiles p on p.id = i.inspected_by
      where i.asset_id = a.id
        and i.inspected_at >= v_start
        and i.inspected_at < v_end
      order by i.inspected_at desc, i.created_at desc
      limit 1
    ),
    'handover', case when v_can_view_issues then (
      select jsonb_build_object(
        'issue_id', h.id,
        'resolved_at', h.resolved_at,
        'note', h.resolution_note,
        'photo_paths', h.handover_photo_paths,
        'resolved_by_name', p.display_name
      )
      from public.ops_tool_issues h
      left join public.profiles p on p.id = h.resolved_by
      where h.replacement_asset_id = a.id
        and h.status = 'RESOLVED'
        and h.resolved_at >= v_start
        and h.resolved_at < v_end
      order by h.resolved_at desc
      limit 1
    ) else null end
  )), '[]'::jsonb)
  into v_rows
  from public.ops_tool_assets a
  where a.contract_id = p_contract_id
    and a.up3_id = p_up3_id
    and a.ulp_id = p_ulp_id
    and (a.commissioned_at is null or a.commissioned_at < v_end)
    and (a.replaced_at is null or a.replaced_at >= v_start);

  return v_rows;
end
$$;

create or replace function public.ops_get_vehicle_range_inspections(
  p_contract_id uuid,
  p_up3_id uuid,
  p_ulp_id uuid,
  p_range_start date
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_start timestamptz;
  v_end timestamptz;
  v_range_end date;
  v_result jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_range_start is null or extract(day from p_range_start) not in (1, 8, 15, 22, 29) then
    raise exception 'Rentang tanggal harus dimulai tanggal 1, 8, 15, 22, atau 29' using errcode = '22023';
  end if;
  if p_ulp_id is null then
    raise exception 'ULP is required';
  end if;
  if not public.ops_vehicle_can_read_inspections(p_contract_id, p_up3_id, p_ulp_id) then
    raise exception 'Tidak berwenang melihat inspeksi kendaraan pada ULP ini' using errcode = '42501';
  end if;

  v_range_end := least(p_range_start + 6, (date_trunc('month', p_range_start) + interval '1 month')::date - 1);
  v_start := p_range_start::timestamp at time zone 'Asia/Pontianak';
  v_end := (v_range_end + 1)::timestamp at time zone 'Asia/Pontianak';

  select coalesce(jsonb_agg((to_jsonb(v) - 'created_at') || jsonb_build_object('inspected_by_name', p.display_name) order by v.slot_id), '[]'::jsonb)
  into v_result
  from (
    select distinct on (slot_id) id, slot_id, period_month, inspected_at, condition, note, photo_paths, inspected_by, created_at
    from public.ops_vehicle_inspections
    where contract_id = p_contract_id
      and up3_id = p_up3_id
      and ulp_id = p_ulp_id
      and inspected_at >= v_start
      and inspected_at < v_end
    order by slot_id, inspected_at desc, created_at desc, id desc
  ) v
  left join public.profiles p on p.id = v.inspected_by;
  return v_result;
end
$$;

revoke all on function public.ops_get_inspection_range_ulp(uuid, uuid, uuid, date) from public, anon;
revoke all on function public.ops_get_inspection_range_overview(uuid, uuid, date) from public, anon;
revoke all on function public.ops_get_tool_inspection_range_coverage(uuid, uuid, uuid, date) from public, anon;
revoke all on function public.ops_get_vehicle_range_inspections(uuid, uuid, uuid, date) from public, anon;
grant execute on function public.ops_get_inspection_range_ulp(uuid, uuid, uuid, date) to authenticated;
grant execute on function public.ops_get_inspection_range_overview(uuid, uuid, date) to authenticated;
grant execute on function public.ops_get_tool_inspection_range_coverage(uuid, uuid, uuid, date) to authenticated;
grant execute on function public.ops_get_vehicle_range_inspections(uuid, uuid, uuid, date) to authenticated;
