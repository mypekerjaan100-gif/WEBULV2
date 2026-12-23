create function public.kehadiran_continue_schedule(
  p_contract_id uuid,
  p_up3_id uuid,
  p_month date,
  p_group_key text,
  p_expected_revision integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_source_month date := (p_month - interval '1 month')::date;
  v_source_days integer;
  v_target_days integer;
  v_unit_id uuid;
  v_source_sheet public.kehadiran_schedule_sheets%rowtype;
  v_target_sheet public.kehadiran_schedule_sheets%rowtype;
  v_target_employee record;
  v_source_employee_id uuid;
  v_codes text[];
  v_cycle integer;
  v_candidate integer;
  v_index integer;
  v_day integer;
  v_matches boolean;
  v_employee_count integer := 0;
  v_cell_count integer := 0;
begin
  if auth.uid() is null then
    raise exception 'Sesi tidak valid' using errcode = '42501';
  end if;
  if p_month is null or extract(day from p_month) <> 1 then
    raise exception 'Periode bulan tujuan tidak valid';
  end if;
  if not kehadiran_private.can_manage_group(
    p_contract_id,
    p_up3_id,
    p_group_key
  ) then
    raise exception 'Anda tidak memiliki izin mengelola kehadiran kelompok ini'
      using errcode = '42501';
  end if;

  v_source_days := extract(day from (p_month - interval '1 day'))::integer;
  v_target_days := extract(day from (p_month + interval '1 month - 1 day'))::integer;
  v_unit_id := kehadiran_private.group_unit_id(p_group_key);

  select source_sheet.*
  into v_source_sheet
  from public.kehadiran_schedule_sheets source_sheet
  where source_sheet.contract_id = p_contract_id
    and source_sheet.up3_id = p_up3_id
    and source_sheet.group_key = p_group_key
    and source_sheet.period_month = v_source_month;

  if v_source_sheet.id is null then
    raise exception 'Jadwal bulan sebelumnya belum tersedia.';
  end if;

  select target_sheet.*
  into v_target_sheet
  from public.kehadiran_schedule_sheets target_sheet
  where target_sheet.contract_id = p_contract_id
    and target_sheet.up3_id = p_up3_id
    and target_sheet.group_key = p_group_key
    and target_sheet.period_month = p_month
  for update;

  if v_target_sheet.id is null then
    if coalesce(p_expected_revision, 0) <> 0 then
      raise exception 'Jadwal berubah di sesi lain. Muat ulang data terbaru.'
        using errcode = '40001';
    end if;
  elsif p_expected_revision is distinct from v_target_sheet.revision then
    raise exception 'Jadwal berubah di sesi lain. Muat ulang data terbaru.'
      using errcode = '40001';
  end if;

  if v_target_sheet.id is not null and exists (
    select 1
    from public.kehadiran_schedule_cells target_cell
    where target_cell.sheet_id = v_target_sheet.id
  ) then
    raise exception 'Jadwal bulan tujuan sudah berisi data dan tidak akan ditimpa.';
  end if;

  if exists (
    select 1
    from public.kehadiran_attendance_sheets attendance
    where attendance.contract_id = p_contract_id
      and attendance.up3_id = p_up3_id
      and attendance.group_key = p_group_key
      and attendance.period_month = p_month
  ) then
    raise exception 'Absensi bulan tujuan sudah tersedia. Jadwal tidak dapat dibuat otomatis.';
  end if;

  if not exists (
    select 1
    from kehadiran_private.group_roster(
      p_contract_id,
      p_up3_id,
      p_group_key,
      p_month
    )
  ) then
    raise exception 'Tidak ada petugas pada kelompok bulan tujuan.';
  end if;

  if v_target_sheet.id is null then
    insert into public.kehadiran_schedule_sheets (
      contract_id,
      up3_id,
      group_key,
      unit_id,
      period_month,
      status,
      revision,
      created_by,
      updated_by
    )
    values (
      p_contract_id,
      p_up3_id,
      p_group_key,
      v_unit_id,
      p_month,
      'DRAFT',
      0,
      auth.uid(),
      auth.uid()
    )
    returning * into v_target_sheet;
  end if;

  for v_target_employee in
    select roster.employee_id, roster.nip, roster.name
    from kehadiran_private.group_roster(
      p_contract_id,
      p_up3_id,
      p_group_key,
      p_month
    ) roster
    order by roster.nip
  loop
    v_employee_count := v_employee_count + 1;
    v_source_employee_id := null;
    v_codes := null;
    v_cycle := null;

    select source_roster.employee_id
    into v_source_employee_id
    from kehadiran_private.group_roster(
      p_contract_id,
      p_up3_id,
      p_group_key,
      v_source_month
    ) source_roster
    where source_roster.nip = v_target_employee.nip
    limit 1;

    if v_source_employee_id is null then
      raise exception 'Pola bulan sebelumnya untuk % (%) tidak ditemukan.',
        v_target_employee.name,
        v_target_employee.nip;
    end if;

    select array_agg(source_cell.code order by source_cell.day)
    into v_codes
    from public.kehadiran_schedule_cells source_cell
    where source_cell.sheet_id = v_source_sheet.id
      and source_cell.employee_id = v_source_employee_id;

    if coalesce(array_length(v_codes, 1), 0) <> v_source_days then
      raise exception 'Jadwal bulan sebelumnya untuk % (%) belum lengkap.',
        v_target_employee.name,
        v_target_employee.nip;
    end if;
    if exists (
      select 1
      from public.kehadiran_schedule_cells source_cell
      where source_cell.sheet_id = v_source_sheet.id
        and source_cell.employee_id = v_source_employee_id
        and source_cell.day not between 1 and v_source_days
    ) then
      raise exception 'Tanggal jadwal bulan sebelumnya untuk % (%) tidak valid.',
        v_target_employee.name,
        v_target_employee.nip;
    end if;

    for v_candidate in 1..floor(v_source_days / 2.0)::integer loop
      v_matches := true;
      for v_index in (v_candidate + 1)..v_source_days loop
        if v_codes[v_index] is distinct from v_codes[v_index - v_candidate] then
          v_matches := false;
          exit;
        end if;
      end loop;
      if v_matches then
        v_cycle := v_candidate;
        exit;
      end if;
    end loop;

    if v_cycle is null then
      raise exception 'Pola rotasi bulan sebelumnya untuk % (%) tidak konsisten.',
        v_target_employee.name,
        v_target_employee.nip;
    end if;

    for v_day in 1..v_target_days loop
      insert into public.kehadiran_schedule_cells (
        sheet_id,
        employee_id,
        day,
        code
      )
      values (
        v_target_sheet.id,
        v_target_employee.employee_id,
        v_day,
        v_codes[((v_source_days + v_day - 1) % v_cycle) + 1]
      );
      v_cell_count := v_cell_count + 1;
    end loop;
  end loop;

  update public.kehadiran_schedule_sheets
  set status = 'DRAFT',
      revision = revision + 1,
      published_at = null,
      published_by = null,
      updated_by = auth.uid(),
      updated_at = now()
  where id = v_target_sheet.id
  returning * into v_target_sheet;

  return jsonb_build_object(
    'status', v_target_sheet.status,
    'revision', v_target_sheet.revision,
    'source_month', v_source_month,
    'target_month', p_month,
    'employee_count', v_employee_count,
    'cell_count', v_cell_count
  );
end;
$$;

revoke all on function public.kehadiran_continue_schedule(
  uuid,
  uuid,
  date,
  text,
  integer
) from public, anon, authenticated;

grant execute on function public.kehadiran_continue_schedule(
  uuid,
  uuid,
  date,
  text,
  integer
) to authenticated;

comment on function public.kehadiran_continue_schedule(
  uuid,
  uuid,
  date,
  text,
  integer
) is 'Creates a draft schedule by continuing each employee rotation from the previous complete month, matched by NIP, without overwriting target cells.';
