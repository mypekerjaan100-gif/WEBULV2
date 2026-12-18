-- Laporan kerusakan baru tetap berada di ULP sampai Koordinator ULP
-- memverifikasi kerusakan. Koordinator Area hanya dapat melihat laporan
-- terbuka yang damage_verified_at-nya sudah terisi.

create or replace function public.ops_get_tool_issue_workflow(p_issue_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when auth.uid() is not null and exists (
      select 1
      from public.ops_tool_issues i
      where i.id = p_issue_id
        and (
          public.ops_tool_can_verify_issue_scope(i.contract_id, i.up3_id, i.ulp_id)
          or public.ops_tool_can_resolve_scope(i.contract_id, i.up3_id, i.ulp_id)
          or (
            i.damage_verified_at is not null
            and public.ops_tool_can_area_issue_scope(i.contract_id, i.up3_id)
          )
        )
    )
    then public.ops_tool_issue_workflow_json(p_issue_id)
    else '{}'::jsonb
  end;
$$;

revoke all on function public.ops_get_tool_issue_workflow(uuid) from public, anon;
grant execute on function public.ops_get_tool_issue_workflow(uuid) to authenticated;

create or replace function public.ops_list_open_tool_issues(
  p_contract_id uuid,
  p_up3_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb;
  area_access boolean;
begin
  area_access := public.ops_tool_can_area_issue_scope(p_contract_id, p_up3_id);

  if auth.uid() is null
    or not (
      area_access
      or public.ops_tool_can_verify_issue_scope(p_contract_id, p_up3_id, null)
    )
  then
    raise exception 'Tidak berwenang melihat laporan kerusakan alat pada scope ini'
      using errcode = '42501';
  end if;

  select coalesce(
    jsonb_agg(
      public.ops_tool_issue_workflow_json(i.id) || jsonb_build_object(
        'ulp_id', i.ulp_id,
        'slot_id', i.slot_id,
        'vehicle_label', s.label,
        'plate_display', s.plate_display,
        'equipment_code', a.equipment_code,
        'equipment_name', a.equipment_name
      )
      order by i.opened_at, i.id
    ),
    '[]'::jsonb
  )
  into result
  from public.ops_tool_issues i
  join public.ops_tool_assets a on a.id = i.asset_id
  join public.ops_prescribed_vehicles s on s.id = i.slot_id
  where i.contract_id = p_contract_id
    and i.up3_id = p_up3_id
    and i.status = 'OPEN'
    and (
      public.ops_tool_can_verify_issue_scope(i.contract_id, i.up3_id, i.ulp_id)
      or (
        area_access
        and i.damage_verified_at is not null
      )
    );

  return result;
end;
$$;

create or replace function public.ops_get_tool_inspection_bundle(
  p_contract_id uuid,
  p_up3_id uuid,
  p_ulp_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  b jsonb;
  v jsonb;
  a jsonb;
  vehicles jsonb := '[]'::jsonb;
  assets jsonb;
  metadata jsonb;
  history jsonb := '[]'::jsonb;
  h jsonb;
  open_issues jsonb := '[]'::jsonb;
  o jsonb;
  can_view_issues boolean;
  can_verify_issues boolean;
  can_resolve_issues boolean;
  area_access boolean;
  area_only boolean;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  can_view_issues := public.ops_tool_can_view_issue_scope(
    p_contract_id, p_up3_id, p_ulp_id
  );
  can_verify_issues := public.ops_tool_can_verify_issue_scope(
    p_contract_id, p_up3_id, p_ulp_id
  );
  can_resolve_issues := public.ops_tool_can_resolve_scope(
    p_contract_id, p_up3_id, p_ulp_id
  );
  area_access := public.ops_tool_can_area_issue_scope(p_contract_id, p_up3_id);
  area_only := area_access and not (can_verify_issues or can_resolve_issues);

  b := public.ops_get_tool_inspection_bundle_before_ulp_scope(
    p_contract_id, p_up3_id, p_ulp_id
  );

  for v in select value from jsonb_array_elements(b->'vehicles')
  loop
    assets := '[]'::jsonb;

    for a in select value from jsonb_array_elements(v->'assets')
    loop
      if not can_view_issues then
        a := a - 'open_issue' - 'handover';
      elsif a ? 'open_issue'
        and a->'open_issue' <> 'null'::jsonb
        and a->'open_issue' is not null
      then
        metadata := public.ops_tool_issue_workflow_json(
          (a->'open_issue'->>'id')::uuid
        );

        if area_only and metadata->>'damage_verified_at' is null then
          a := a - 'open_issue' - 'handover';
        else
          a := jsonb_set(
            a,
            '{open_issue}',
            (a->'open_issue') || metadata
          );
        end if;
      end if;

      assets := assets || jsonb_build_array(a);
    end loop;

    vehicles := vehicles || jsonb_build_array(
      jsonb_set(v, '{assets}', assets)
    );
  end loop;

  if can_view_issues then
    for h in select value from jsonb_array_elements(b->'history')
    loop
      metadata := public.ops_tool_issue_workflow_json((h->>'issue_id')::uuid);
      history := history || jsonb_build_array(h || metadata);
    end loop;
  else
    b := b - 'history';
  end if;

  if can_verify_issues then
    for o in
      select value
      from jsonb_array_elements(coalesce(b->'open_issues', '[]'::jsonb))
    loop
      metadata := public.ops_tool_issue_workflow_json((o->>'id')::uuid);
      open_issues := open_issues || jsonb_build_array(o || metadata);
    end loop;
    b := b || jsonb_build_object('open_issues', open_issues);
  else
    b := b - 'open_issues';
  end if;

  return b || jsonb_build_object(
    'vehicles', vehicles,
    'history', history
  );
end;
$$;

revoke all on function public.ops_get_tool_inspection_bundle(uuid, uuid, uuid)
  from public, anon;
grant execute on function public.ops_get_tool_inspection_bundle(uuid, uuid, uuid)
  to authenticated;

notify pgrst, 'reload schema';
