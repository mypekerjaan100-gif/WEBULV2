-- Tampilkan lokasi penempatan historis (kantor unit/Kantor Jaga) pada roster
-- Kehadiran. Wrapper mempertahankan seluruh kontrak RPC lama dan hanya
-- memperkaya setiap pegawai dengan lokasi yang berlaku pada akhir periode.

alter function public.kehadiran_get_month(uuid, uuid, date)
  rename to kehadiran_get_month_without_locations;

revoke all on function public.kehadiran_get_month_without_locations(uuid, uuid, date)
  from public, anon, authenticated;

create function public.kehadiran_get_month(
  p_contract_id uuid,
  p_up3_id uuid,
  p_month date
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_payload jsonb;
  v_month_end date;
begin
  v_payload := public.kehadiran_get_month_without_locations(
    p_contract_id,
    p_up3_id,
    p_month
  );
  v_month_end := (p_month + interval '1 month - 1 day')::date;

  select jsonb_set(
    v_payload,
    '{groups}',
    coalesce(
      jsonb_agg(
        g.item || jsonb_build_object(
          'employees',
          coalesce(group_employees.items, '[]'::jsonb)
        )
        order by g.ordinality
      ),
      '[]'::jsonb
    )
  )
  into v_payload
  from jsonb_array_elements(coalesce(v_payload->'groups', '[]'::jsonb))
    with ordinality as g(item, ordinality)
  left join lateral (
    select jsonb_agg(
      e.item || jsonb_build_object(
        'work_location_name', location_at_month.location_name,
        'work_location_type', location_at_month.location_type
      )
      order by e.ordinality
    ) as items
    from jsonb_array_elements(coalesce(g.item->'employees', '[]'::jsonb))
      with ordinality as e(item, ordinality)
    left join lateral (
      select
        lnh.name as location_name,
        l.type as location_type
      from public.employee_work_location_history ewlh
      join public.locations l
        on l.id = ewlh.location_id
       and l.contract_id = p_contract_id
       and l.up3_id = p_up3_id
      join public.location_name_history lnh
        on lnh.location_id = l.id
       and lnh.effective_from <= v_month_end
       and (lnh.effective_to is null or lnh.effective_to > v_month_end)
      where ewlh.employee_id = (e.item->>'employee_id')::uuid
        and ewlh.effective_from <= v_month_end
        and (ewlh.effective_to is null or ewlh.effective_to > v_month_end)
      order by ewlh.effective_from desc, lnh.effective_from desc
      limit 1
    ) location_at_month on true
  ) group_employees on true;

  return v_payload;
end;
$$;

revoke all on function public.kehadiran_get_month(uuid, uuid, date)
  from public, anon;
grant execute on function public.kehadiran_get_month(uuid, uuid, date)
  to authenticated;

comment on function public.kehadiran_get_month(uuid, uuid, date) is
  'Membaca Kehadiran bulanan beserta lokasi penempatan historis setiap pegawai.';
