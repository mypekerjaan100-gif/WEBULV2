-- Cakupan inspeksi per unit kini membawa detail bukti pada periode terpilih:
-- inspeksi terakhir di periode tersebut dan serah terima alat pengganti
-- yang selesai pada periode tersebut. Bukti serah terima hanya dikirim untuk
-- pengguna yang berhak melihat laporan kerusakan.

create or replace function public.ops_get_tool_inspection_period_coverage(
  p_contract_id uuid,
  p_up3_id uuid,
  p_ulp_id uuid,
  p_period_month date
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
  v_rows jsonb;
  v_can_view_issues boolean;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_ulp_id is null or p_period_month is null then
    raise exception 'ULP dan periode wajib diisi';
  end if;
  if not public.ops_tool_can_read_scope(p_contract_id, p_up3_id, p_ulp_id) then
    raise exception 'Tidak berwenang melihat alat pada ULP ini' using errcode = '42501';
  end if;
  perform public.ops_prescribed_assert_scope(p_contract_id, p_up3_id, p_ulp_id);

  v_start := date_trunc('month', p_period_month) at time zone 'Asia/Pontianak';
  v_end := (date_trunc('month', p_period_month) + interval '1 month') at time zone 'Asia/Pontianak';
  v_can_view_issues := public.ops_tool_can_view_issue_scope(p_contract_id, p_up3_id, p_ulp_id);

  select coalesce(jsonb_agg(jsonb_build_object(
    'asset_id', a.id,
    'present', (
      (a.commissioned_at is null or a.commissioned_at < v_end)
      and (a.replaced_at is null or a.replaced_at >= v_end)
    ),
    'inspected_in_period', exists (
      select 1
      from public.ops_tool_inspections i
      where i.asset_id = a.id
        and i.inspected_at >= v_start
        and i.inspected_at < v_end
    ),
    'handed_over_in_period', exists (
      select 1
      from public.ops_tool_issues h
      where h.replacement_asset_id = a.id
        and h.status = 'RESOLVED'
        and h.resolved_at >= v_start
        and h.resolved_at < v_end
    ),
    'last_inspection_at', (
      select max(i.inspected_at)
      from public.ops_tool_inspections i
      where i.asset_id = a.id
        and i.inspected_at >= v_start
        and i.inspected_at < v_end
    ),
    'last_handover_at', (
      select max(h.resolved_at)
      from public.ops_tool_issues h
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
    and a.status = 'ACTIVE';

  return v_rows;
end
$$;

revoke all on function public.ops_get_tool_inspection_period_coverage(uuid, uuid, uuid, date) from public, anon;
grant execute on function public.ops_get_tool_inspection_period_coverage(uuid, uuid, uuid, date) to authenticated;
