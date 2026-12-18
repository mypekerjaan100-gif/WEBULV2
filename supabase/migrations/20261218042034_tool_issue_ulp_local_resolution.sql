-- Cabang penyelesaian laporan kerusakan:
-- 1. Koordinator ULP memverifikasi tanpa otomatis mengirim ke Area.
-- 2. ULP memilih menyelesaikan penggantian sendiri atau meneruskan ke Area.
-- 3. Kedua jalur tetap ditutup oleh konfirmasi penerimaan akhir K3.

alter table public.ops_tool_issues
  add column if not exists workflow_route text,
  add column if not exists routed_to_area_at timestamptz,
  add column if not exists routed_to_area_by uuid references auth.users(id),
  add column if not exists routing_note text,
  add column if not exists ulp_local_completed_at timestamptz,
  add column if not exists ulp_local_completed_by uuid references auth.users(id),
  add column if not exists ulp_local_completion_note text,
  add column if not exists ulp_local_photo_paths jsonb;

-- Tahap Area yang sudah pernah berjalan harus tetap melanjutkan jalur Area.
-- Trigger lama belum mengenal kolom jalur baru, jadi hanya dilepas selama backfill.
alter table public.ops_tool_issues disable trigger trg_ops_tool_issues_guard;

update public.ops_tool_issues
set workflow_route = 'AREA',
    damage_verified_at = coalesce(damage_verified_at, area_approved_at),
    damage_verified_by = coalesce(damage_verified_by, area_approved_by),
    damage_verification_note = case
      when damage_verified_at is null then coalesce(
        nullif(btrim(damage_verification_note), ''),
        'Verifikasi tercatat dari persetujuan Area sebelum pemisahan jalur.'
      )
      else damage_verification_note
    end,
    routed_to_area_at = coalesce(routed_to_area_at, damage_verified_at, area_approved_at),
    routed_to_area_by = coalesce(routed_to_area_by, damage_verified_by, area_approved_by),
    routing_note = coalesce(
      nullif(btrim(routing_note), ''),
      'Diteruskan ke Koordinator Area sebelum pemisahan jalur diterapkan.'
    )
where workflow_route is null
  and area_approved_at is not null;

alter table public.ops_tool_issues enable trigger trg_ops_tool_issues_guard;

alter table public.ops_tool_issues
  drop constraint if exists tool_issue_route_choice,
  add constraint tool_issue_route_choice check (
    (
      workflow_route is null
      and routed_to_area_at is null
      and routed_to_area_by is null
      and routing_note is null
      and ulp_local_completed_at is null
      and ulp_local_completed_by is null
      and ulp_local_completion_note is null
      and ulp_local_photo_paths is null
      and area_approved_at is null
    )
    or (
      workflow_route = 'AREA'
      and damage_verified_at is not null
      and routed_to_area_at is not null
      and routed_to_area_by is not null
      and length(btrim(coalesce(routing_note, ''))) between 1 and 2000
      and ulp_local_completed_at is null
      and ulp_local_completed_by is null
      and ulp_local_completion_note is null
      and ulp_local_photo_paths is null
    )
    or (
      workflow_route = 'ULP'
      and damage_verified_at is not null
      and routed_to_area_at is null
      and routed_to_area_by is null
      and routing_note is null
      and ulp_local_completed_at is not null
      and ulp_local_completed_by is not null
      and length(btrim(coalesce(ulp_local_completion_note, ''))) between 1 and 2000
      and ulp_local_photo_paths is not null
      and area_approved_at is null
      and area_handed_over_at is null
      and ulp_received_at is null
      and ulp_handed_over_at is null
    )
  ),
  drop constraint if exists tool_issue_local_photos,
  add constraint tool_issue_local_photos check (
    ulp_local_photo_paths is null
    or (
      jsonb_typeof(ulp_local_photo_paths) = 'array'
      and jsonb_array_length(ulp_local_photo_paths) between 1 and 5
    )
  ),
  drop constraint if exists tool_issue_route_time_order,
  add constraint tool_issue_route_time_order check (
    (routed_to_area_at is null or routed_to_area_at >= damage_verified_at)
    and (
      ulp_local_completed_at is null
      or ulp_local_completed_at >= damage_verified_at
    )
  );

create index if not exists ops_tool_issues_area_queue_idx
  on public.ops_tool_issues (contract_id, up3_id, opened_at, id)
  where status = 'OPEN' and workflow_route = 'AREA';

create or replace function public.ops_tool_issue_workflow_json(p_issue_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select jsonb_build_object(
      'id', i.id,
      'asset_id', i.asset_id,
      'status', i.status,
      'opened_at', i.opened_at,
      'opened_by', i.opened_by,
      'opened_by_name', ob.display_name,
      'note', i.note,
      'revision', i.revision,
      'damage_photo_paths', ins.photo_paths,
      'damage_verified_at', i.damage_verified_at,
      'damage_verified_by', i.damage_verified_by,
      'damage_verification_note', i.damage_verification_note,
      'damage_verified_by_name', dv.display_name
    ) || jsonb_build_object(
      'workflow_route', i.workflow_route,
      'routed_to_area_at', i.routed_to_area_at,
      'routed_to_area_by', i.routed_to_area_by,
      'routing_note', i.routing_note,
      'routed_to_area_by_name', ra.display_name,
      'ulp_local_completed_at', i.ulp_local_completed_at,
      'ulp_local_completed_by', i.ulp_local_completed_by,
      'ulp_local_completion_note', i.ulp_local_completion_note,
      'ulp_local_photo_paths', i.ulp_local_photo_paths,
      'ulp_local_completed_by_name', lc.display_name
    ) || jsonb_build_object(
      'area_approved_at', i.area_approved_at,
      'area_approved_by', i.area_approved_by,
      'area_approval_note', i.area_approval_note,
      'area_approved_by_name', aa.display_name,
      'area_handed_over_at', i.area_handed_over_at,
      'area_handed_over_by', i.area_handed_over_by,
      'area_handover_note', i.area_handover_note,
      'area_handover_photo_paths', i.area_handover_photo_paths,
      'area_handed_over_by_name', ah.display_name
    ) || jsonb_build_object(
      'ulp_received_at', i.ulp_received_at,
      'ulp_received_by', i.ulp_received_by,
      'ulp_receipt_note', i.ulp_receipt_note,
      'ulp_received_by_name', ur.display_name,
      'ulp_handed_over_at', i.ulp_handed_over_at,
      'ulp_handed_over_by', i.ulp_handed_over_by,
      'ulp_handover_note', i.ulp_handover_note,
      'ulp_handover_photo_paths', i.ulp_handover_photo_paths,
      'ulp_handed_over_by_name', uh.display_name,
      'resolved_at', i.resolved_at,
      'resolved_by', i.resolved_by,
      'resolved_by_name', rb.display_name,
      'resolution_note', i.resolution_note,
      'handover_photo_paths', i.handover_photo_paths,
      'replacement_asset_id', i.replacement_asset_id,
      'age_at_failure_months', i.age_at_failure_months,
      'standard_life_months', i.standard_life_months,
      'damaged_before_life', i.damaged_before_life,
      'handover_verified_at', i.handover_verified_at,
      'handover_verified_by', i.handover_verified_by,
      'handover_verified_by_name', hv.display_name
    )
    from public.ops_tool_issues i
    left join public.ops_tool_inspections ins on ins.id = i.inspection_id
    left join public.profiles ob on ob.id = i.opened_by
    left join public.profiles dv on dv.id = i.damage_verified_by
    left join public.profiles ra on ra.id = i.routed_to_area_by
    left join public.profiles lc on lc.id = i.ulp_local_completed_by
    left join public.profiles aa on aa.id = i.area_approved_by
    left join public.profiles ah on ah.id = i.area_handed_over_by
    left join public.profiles ur on ur.id = i.ulp_received_by
    left join public.profiles uh on uh.id = i.ulp_handed_over_by
    left join public.profiles rb on rb.id = i.resolved_by
    left join public.profiles hv on hv.id = i.handover_verified_by
    where i.id = p_issue_id
  ), '{}'::jsonb);
$$;

revoke all on function public.ops_tool_issue_workflow_json(uuid)
  from public, anon, authenticated, service_role;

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
            i.workflow_route = 'AREA'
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
        and i.workflow_route = 'AREA'
      )
    );

  return result;
end;
$$;

create or replace function public.ops_tool_issues_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  allowed text[];
  ready_at timestamptz;
begin
  if tg_op = 'DELETE' then
    raise exception 'Laporan kerusakan tidak dapat dihapus';
  end if;
  if old.status <> 'OPEN' then
    raise exception 'Laporan kerusakan yang sudah selesai tidak dapat diubah';
  end if;

  if new.status = 'RESOLVED' then
    ready_at := case
      when old.workflow_route = 'ULP' then old.ulp_local_completed_at
      else old.ulp_handed_over_at
    end;
    if ready_at is null then
      raise exception 'Menunggu Koordinator ULP menyerahkan alat pengganti ke K3';
    end if;
    if not public.ops_tool_can_resolve_scope(old.contract_id, old.up3_id, old.ulp_id) then
      raise exception 'Hanya K3 yang dapat mengonfirmasi penerimaan akhir'
        using errcode = '42501';
    end if;
    if date_trunc('minute', new.resolved_at) < date_trunc('minute', ready_at) then
      raise exception 'Konfirmasi K3 tidak boleh sebelum penyerahan Koordinator ULP';
    end if;
    if btrim(coalesce(new.resolution_note, '')) = '' then
      raise exception 'Catatan penerimaan akhir wajib diisi';
    end if;
    allowed := array[
      'status', 'resolved_at', 'resolved_by', 'resolution_note',
      'handover_photo_paths', 'replacement_asset_id',
      'age_at_failure_months', 'standard_life_months',
      'damaged_before_life', 'revision', 'updated_at'
    ];
  elsif old.damage_verified_at is null and new.damage_verified_at is not null then
    if not public.ops_tool_can_verify_issue_scope(old.contract_id, old.up3_id, old.ulp_id)
      or new.damage_verified_by is distinct from auth.uid()
    then
      raise exception 'Hanya Koordinator ULP yang dapat memverifikasi kerusakan'
        using errcode = '42501';
    end if;
    if btrim(coalesce(new.damage_verification_note, '')) = '' then
      raise exception 'Hasil verifikasi kerusakan wajib diisi';
    end if;
    allowed := array[
      'damage_verified_at', 'damage_verified_by',
      'damage_verification_note', 'revision', 'updated_at'
    ];
  elsif old.workflow_route is null and new.workflow_route = 'AREA' then
    if old.damage_verified_at is null
      or not public.ops_tool_can_verify_issue_scope(old.contract_id, old.up3_id, old.ulp_id)
      or new.routed_to_area_by is distinct from auth.uid()
    then
      raise exception 'Hanya Koordinator ULP yang dapat meneruskan laporan ke Area'
        using errcode = '42501';
    end if;
    allowed := array[
      'workflow_route', 'routed_to_area_at', 'routed_to_area_by',
      'routing_note', 'revision', 'updated_at'
    ];
  elsif old.workflow_route is null and new.workflow_route = 'ULP' then
    if old.damage_verified_at is null
      or not public.ops_tool_can_verify_issue_scope(old.contract_id, old.up3_id, old.ulp_id)
      or new.ulp_local_completed_by is distinct from auth.uid()
    then
      raise exception 'Hanya Koordinator ULP yang dapat menyelesaikan penggantian di ULP'
        using errcode = '42501';
    end if;
    allowed := array[
      'workflow_route', 'ulp_local_completed_at', 'ulp_local_completed_by',
      'ulp_local_completion_note', 'ulp_local_photo_paths',
      'revision', 'updated_at'
    ];
  elsif old.area_approved_at is null and new.area_approved_at is not null then
    if old.workflow_route <> 'AREA'
      or not public.ops_tool_can_area_issue_scope(old.contract_id, old.up3_id)
      or new.area_approved_by is distinct from auth.uid()
    then
      raise exception 'Hanya Koordinator Area yang dapat menyetujui penggantian'
        using errcode = '42501';
    end if;
    if btrim(coalesce(new.area_approval_note, '')) = '' then
      raise exception 'Catatan persetujuan wajib diisi';
    end if;
    allowed := array[
      'area_approved_at', 'area_approved_by', 'area_approval_note',
      'revision', 'updated_at'
    ];
  elsif old.area_handed_over_at is null and new.area_handed_over_at is not null then
    if old.area_approved_at is null
      or not public.ops_tool_can_area_issue_scope(old.contract_id, old.up3_id)
      or new.area_handed_over_by is distinct from auth.uid()
    then
      raise exception 'Hanya Koordinator Area yang dapat menyerahkan alat pengganti'
        using errcode = '42501';
    end if;
    if btrim(coalesce(new.area_handover_note, '')) = '' then
      raise exception 'Catatan penyerahan Koordinator Area wajib diisi';
    end if;
    allowed := array[
      'area_handed_over_at', 'area_handed_over_by',
      'area_handover_note', 'area_handover_photo_paths',
      'revision', 'updated_at'
    ];
  elsif old.ulp_received_at is null and new.ulp_received_at is not null then
    if old.area_handed_over_at is null
      or not public.ops_tool_can_verify_issue_scope(old.contract_id, old.up3_id, old.ulp_id)
      or new.ulp_received_by is distinct from auth.uid()
    then
      raise exception 'Hanya Koordinator ULP yang dapat mengonfirmasi penerimaan'
        using errcode = '42501';
    end if;
    if btrim(coalesce(new.ulp_receipt_note, '')) = '' then
      raise exception 'Catatan penerimaan Koordinator ULP wajib diisi';
    end if;
    allowed := array[
      'ulp_received_at', 'ulp_received_by', 'ulp_receipt_note',
      'revision', 'updated_at'
    ];
  elsif old.ulp_handed_over_at is null and new.ulp_handed_over_at is not null then
    if old.ulp_received_at is null
      or not public.ops_tool_can_verify_issue_scope(old.contract_id, old.up3_id, old.ulp_id)
      or new.ulp_handed_over_by is distinct from auth.uid()
    then
      raise exception 'Hanya Koordinator ULP yang dapat menyerahkan alat ke K3'
        using errcode = '42501';
    end if;
    if btrim(coalesce(new.ulp_handover_note, '')) = '' then
      raise exception 'Catatan penyerahan kepada K3 wajib diisi';
    end if;
    allowed := array[
      'ulp_handed_over_at', 'ulp_handed_over_by',
      'ulp_handover_note', 'ulp_handover_photo_paths',
      'revision', 'updated_at'
    ];
  else
    raise exception 'Tahap alur laporan kerusakan tidak valid';
  end if;

  if (to_jsonb(new) - allowed) is distinct from (to_jsonb(old) - allowed) then
    raise exception 'Perubahan laporan di luar tahap yang diizinkan';
  end if;

  new.revision := old.revision + 1;
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.ops_advance_tool_issue(
  p_issue_id uuid,
  p_action text,
  p_occurred_at timestamptz,
  p_note text,
  p_photo_paths jsonb,
  p_expected_revision integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  i public.ops_tool_issues;
  v_action text := upper(btrim(coalesce(p_action, '')));
  v_note text := btrim(coalesce(p_note, ''));
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into i
  from public.ops_tool_issues
  where id = p_issue_id
  for update;

  if not found or i.status <> 'OPEN' then
    raise exception 'Laporan kerusakan tidak ditemukan atau sudah selesai';
  end if;
  if i.revision is distinct from p_expected_revision then
    raise exception 'Laporan berubah; muat ulang' using errcode = '40001';
  end if;
  if v_note = '' then
    raise exception 'Catatan tahap wajib diisi';
  end if;
  if length(v_note) > 2000 then
    raise exception 'Catatan maksimal 2000 karakter';
  end if;
  if p_occurred_at is null
    or not isfinite(p_occurred_at)
    or date_trunc('minute', p_occurred_at) > date_trunc('minute', now())
  then
    raise exception 'Waktu tahap tidak valid';
  end if;
  if date_trunc('minute', p_occurred_at) < date_trunc('minute', i.opened_at) then
    raise exception 'Waktu tahap tidak boleh sebelum laporan kerusakan';
  end if;

  if v_action = 'VERIFY_DAMAGE' then
    if i.damage_verified_at is not null then
      raise exception 'Kerusakan sudah diverifikasi';
    end if;
    update public.ops_tool_issues
    set damage_verified_at = p_occurred_at,
        damage_verified_by = auth.uid(),
        damage_verification_note = v_note
    where id = i.id
    returning * into i;
  elsif v_action = 'FORWARD_AREA' then
    if i.damage_verified_at is null or i.workflow_route is not null then
      raise exception 'Laporan belum siap diteruskan atau jalur sudah dipilih';
    end if;
    if date_trunc('minute', p_occurred_at) < date_trunc('minute', i.damage_verified_at) then
      raise exception 'Waktu penerusan tidak boleh sebelum verifikasi kerusakan';
    end if;
    update public.ops_tool_issues
    set workflow_route = 'AREA',
        routed_to_area_at = p_occurred_at,
        routed_to_area_by = auth.uid(),
        routing_note = v_note
    where id = i.id
    returning * into i;
  elsif v_action = 'ULP_COMPLETE' then
    if i.damage_verified_at is null or i.workflow_route is not null then
      raise exception 'Laporan belum siap diselesaikan atau jalur sudah dipilih';
    end if;
    if date_trunc('minute', p_occurred_at) < date_trunc('minute', i.damage_verified_at) then
      raise exception 'Waktu penyelesaian tidak boleh sebelum verifikasi kerusakan';
    end if;
    perform public.ops_tool_validate_photo_paths(
      i.contract_id, i.up3_id, i.ulp_id, p_photo_paths
    );
    update public.ops_tool_issues
    set workflow_route = 'ULP',
        ulp_local_completed_at = p_occurred_at,
        ulp_local_completed_by = auth.uid(),
        ulp_local_completion_note = v_note,
        ulp_local_photo_paths = p_photo_paths
    where id = i.id
    returning * into i;
  elsif v_action = 'AREA_APPROVE' then
    if i.workflow_route <> 'AREA' or i.area_approved_at is not null then
      raise exception 'Laporan belum diteruskan ke Area atau sudah disetujui';
    end if;
    if date_trunc('minute', p_occurred_at) < date_trunc('minute', i.routed_to_area_at) then
      raise exception 'Waktu persetujuan tidak boleh sebelum laporan diteruskan';
    end if;
    update public.ops_tool_issues
    set area_approved_at = p_occurred_at,
        area_approved_by = auth.uid(),
        area_approval_note = v_note
    where id = i.id
    returning * into i;
  elsif v_action = 'AREA_HANDOVER' then
    if i.area_approved_at is null or i.area_handed_over_at is not null then
      raise exception 'Laporan belum siap diserahkan Koordinator Area atau sudah diserahkan';
    end if;
    if date_trunc('minute', p_occurred_at) < date_trunc('minute', i.area_approved_at) then
      raise exception 'Waktu penyerahan tidak boleh sebelum persetujuan Koordinator Area';
    end if;
    perform public.ops_tool_validate_photo_paths(
      i.contract_id, i.up3_id, i.ulp_id, p_photo_paths
    );
    update public.ops_tool_issues
    set area_handed_over_at = p_occurred_at,
        area_handed_over_by = auth.uid(),
        area_handover_note = v_note,
        area_handover_photo_paths = p_photo_paths
    where id = i.id
    returning * into i;
  elsif v_action = 'ULP_RECEIVE' then
    if i.area_handed_over_at is null or i.ulp_received_at is not null then
      raise exception 'Laporan belum siap diterima Koordinator ULP atau sudah dikonfirmasi';
    end if;
    if date_trunc('minute', p_occurred_at) < date_trunc('minute', i.area_handed_over_at) then
      raise exception 'Waktu penerimaan tidak boleh sebelum penyerahan Koordinator Area';
    end if;
    update public.ops_tool_issues
    set ulp_received_at = p_occurred_at,
        ulp_received_by = auth.uid(),
        ulp_receipt_note = v_note
    where id = i.id
    returning * into i;
  elsif v_action = 'ULP_HANDOVER' then
    if i.ulp_received_at is null or i.ulp_handed_over_at is not null then
      raise exception 'Laporan belum siap diserahkan kepada K3 atau sudah diserahkan';
    end if;
    if date_trunc('minute', p_occurred_at) < date_trunc('minute', i.ulp_received_at) then
      raise exception 'Waktu penyerahan tidak boleh sebelum penerimaan Koordinator ULP';
    end if;
    perform public.ops_tool_validate_photo_paths(
      i.contract_id, i.up3_id, i.ulp_id, p_photo_paths
    );
    update public.ops_tool_issues
    set ulp_handed_over_at = p_occurred_at,
        ulp_handed_over_by = auth.uid(),
        ulp_handover_note = v_note,
        ulp_handover_photo_paths = p_photo_paths
    where id = i.id
    returning * into i;
  else
    raise exception 'Aksi alur laporan kerusakan tidak dikenal';
  end if;

  return to_jsonb(i);
end;
$$;

create or replace function public.ops_resolve_tool_issue(
  p_issue_id uuid,
  p_resolved_at timestamptz,
  p_note text,
  p_photo_paths jsonb,
  p_expected_revision integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  i public.ops_tool_issues;
  a public.ops_tool_assets;
  replacement public.ops_tool_assets;
  v_note text := btrim(coalesce(p_note, ''));
  ready_at timestamptz;
  age integer;
  life integer;
  before_life boolean;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into i
  from public.ops_tool_issues
  where id = p_issue_id
  for update;

  if not found or i.status <> 'OPEN' then
    raise exception 'Laporan kerusakan tidak ditemukan atau sudah selesai';
  end if;
  if i.revision is distinct from p_expected_revision then
    raise exception 'Laporan berubah; muat ulang' using errcode = '40001';
  end if;
  if not public.ops_tool_can_resolve_scope(i.contract_id, i.up3_id, i.ulp_id) then
    raise exception 'Hanya K3 pada ULP ini yang dapat mengonfirmasi penerimaan akhir'
      using errcode = '42501';
  end if;

  ready_at := case
    when i.workflow_route = 'ULP' then i.ulp_local_completed_at
    else i.ulp_handed_over_at
  end;
  if ready_at is null then
    raise exception 'Menunggu Koordinator ULP menyerahkan alat pengganti ke K3';
  end if;
  if v_note = '' then
    raise exception 'Catatan penerimaan akhir wajib diisi';
  end if;
  if length(v_note) > 2000 then
    raise exception 'Catatan maksimal 2000 karakter';
  end if;
  if p_resolved_at is null
    or not isfinite(p_resolved_at)
    or date_trunc('minute', p_resolved_at) > date_trunc('minute', now())
  then
    raise exception 'Waktu konfirmasi penerimaan tidak valid';
  end if;
  if date_trunc('minute', p_resolved_at) < date_trunc('minute', ready_at) then
    raise exception 'Waktu konfirmasi tidak boleh sebelum penyerahan Koordinator ULP';
  end if;

  perform public.ops_tool_validate_photo_paths(
    i.contract_id, i.up3_id, i.ulp_id, p_photo_paths
  );

  select * into a
  from public.ops_tool_assets
  where id = i.asset_id
  for update;
  if not found or a.status <> 'ACTIVE' then
    raise exception 'Alat yang rusak sudah tidak aktif';
  end if;

  age := i.age_at_failure_months;
  life := coalesce(a.useful_life_months, i.standard_life_months);
  before_life := case
    when age is null or life is null then null
    else age < life
  end;

  update public.ops_tool_assets
  set status = 'REPLACED',
      replaced_at = p_resolved_at,
      replaced_by = auth.uid()
  where id = a.id;

  insert into public.ops_tool_assets(
    contract_id, up3_id, ulp_id, slot_id, equipment_id,
    equipment_code, equipment_name, equipment_category, equipment_unit,
    specification, asset_sequence, useful_life_months, status,
    commissioned_at, commissioned_by, created_by, updated_by
  )
  values (
    a.contract_id, a.up3_id, a.ulp_id, a.slot_id, a.equipment_id,
    a.equipment_code, a.equipment_name, a.equipment_category, a.equipment_unit,
    a.specification, a.asset_sequence, life, 'ACTIVE',
    p_resolved_at, auth.uid(), auth.uid(), auth.uid()
  )
  returning * into replacement;

  update public.ops_tool_issues
  set status = 'RESOLVED',
      resolved_at = p_resolved_at,
      resolved_by = auth.uid(),
      resolution_note = v_note,
      handover_photo_paths = p_photo_paths,
      replacement_asset_id = replacement.id,
      age_at_failure_months = age,
      standard_life_months = life,
      damaged_before_life = before_life
  where id = i.id
  returning * into i;

  return jsonb_build_object(
    'issue', to_jsonb(i),
    'replacement_asset', to_jsonb(replacement)
  );
end;
$$;

-- Area hanya melihat laporan yang benar-benar telah diteruskan.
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
        if area_only and metadata->>'workflow_route' is distinct from 'AREA' then
          a := a - 'open_issue' - 'handover';
        else
          a := jsonb_set(a, '{open_issue}', (a->'open_issue') || metadata);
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

  return b || jsonb_build_object('vehicles', vehicles, 'history', history);
end;
$$;

revoke all on function public.ops_advance_tool_issue(
  uuid, text, timestamptz, text, jsonb, integer
) from public, anon;
grant execute on function public.ops_advance_tool_issue(
  uuid, text, timestamptz, text, jsonb, integer
) to authenticated;

revoke all on function public.ops_list_open_tool_issues(uuid, uuid)
  from public, anon;
grant execute on function public.ops_list_open_tool_issues(uuid, uuid)
  to authenticated;

revoke all on function public.ops_resolve_tool_issue(
  uuid, timestamptz, text, jsonb, integer
) from public, anon;
grant execute on function public.ops_resolve_tool_issue(
  uuid, timestamptz, text, jsonb, integer
) to authenticated;

revoke all on function public.ops_get_tool_inspection_bundle(uuid, uuid, uuid)
  from public, anon;
grant execute on function public.ops_get_tool_inspection_bundle(uuid, uuid, uuid)
  to authenticated;

notify pgrst, 'reload schema';
