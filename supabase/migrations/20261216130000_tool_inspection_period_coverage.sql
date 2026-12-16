-- Cakupan inspeksi alat per unit fisik mengikuti periode bulan yang dipilih.
-- Aturan sama dengan laporan kondisi bulanan: unit dihitung sudah diinspeksi
-- jika ada inspeksi pada bulan tersebut atau serah terima alat pengganti yang
-- selesai pada bulan tersebut, dan unit sudah ada pada akhir periode.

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
    )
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
