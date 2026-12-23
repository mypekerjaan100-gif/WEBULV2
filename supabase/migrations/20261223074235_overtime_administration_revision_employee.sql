-- Only the single participant in an administrative revision can be replaced.
-- Keep the entry ID (evidence and history references) and reuse the existing
-- revision save for date/time validation, financial totals, and status checks.
create or replace function public.save_overtime_administration_revision_employee(
  p_activity_id uuid,
  p_revision_entry_id uuid,
  p_overtime_date date,
  p_started_at timestamptz,
  p_ended_at timestamptz,
  p_expected_updated_at timestamptz,
  p_employee_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_activity public.overtime_activities%rowtype;
  v_target public.overtime_entries%rowtype;
  v_name text;
  v_rate numeric(18,2);
  v_saved_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into v_activity from public.overtime_activities
  where id = p_activity_id for update;
  if not found or v_activity.deleted_at is not null then
    raise exception 'Overtime activity is not available';
  end if;
  if public.auth_can_mutate_overtime_work_l3(
    v_activity.contract_id, v_activity.up3_id, v_activity.unit_id
  ) is not true then
    raise exception 'Hanya pengelola unit pengajuan yang dapat mengganti pegawai' using errcode = '42501';
  end if;
  if v_activity.type is distinct from 'WORK'
    or v_activity.work_category is distinct from 'ADMINISTRASI'
    or v_activity.status is distinct from 'CORRECTION_REQUIRED' then
    raise exception 'Penggantian pegawai hanya untuk Lembur Administrasi berstatus Perlu Revisi';
  end if;
  if p_expected_updated_at is null or v_activity.updated_at is distinct from p_expected_updated_at then
    raise exception 'Data sudah berubah. Muat ulang daftar lembur lalu buka kembali revisinya.';
  end if;

  select * into v_target from public.overtime_entries
  where id = p_revision_entry_id and activity_id = p_activity_id for update;
  if not found or v_target.approval_status is distinct from 'CORRECTION_REQUIRED' then
    raise exception 'Hanya peserta yang ditolak dapat diganti';
  end if;
  if exists (select 1 from public.overtime_entries
    where activity_id = p_activity_id and id <> p_revision_entry_id) then
    raise exception 'Penggantian pegawai hanya berlaku untuk lembur satu peserta';
  end if;
  if clock_timestamp() > v_target.revision_deadline_at
    or clock_timestamp() > v_activity.revision_deadline_at then
    raise exception 'Batas revisi telah lewat. Transaksi Lembur sudah kedaluwarsa.';
  end if;
  if p_employee_id is null or p_overtime_date is null then
    raise exception 'Pegawai pengganti dan tanggal lembur wajib diisi';
  end if;
  if p_employee_id <> v_target.employee_id then
    if public.overtime_employee_is_eligible_l2(
      p_employee_id, v_activity.contract_id, v_activity.up3_id, v_activity.unit_id, p_overtime_date
    ) is not true then
      raise exception 'Pegawai pengganti tidak memenuhi syarat pada unit dan tanggal lembur ini';
    end if;
    select upper(e.name) into v_name from public.employees e where e.id = p_employee_id;
    select r.hourly_rate into v_rate from public.employee_hourly_rate_history r
    where r.employee_id = p_employee_id
      and r.effective_from <= p_overtime_date
      and (r.effective_to is null or p_overtime_date < r.effective_to)
    order by r.effective_from desc limit 1;
    if v_name is null or v_rate is null then
      raise exception 'Nama atau tarif pegawai pengganti tidak ditemukan pada tanggal lembur';
    end if;

    -- The existing save uses the snapshot for unchanged dates and resolves
    -- the rate again for changed dates. Any failed save rolls this swap back.
    update public.overtime_entries
    set employee_id = p_employee_id,
        employee_name_snapshot = v_name,
        hourly_rate_snapshot = v_rate,
        updated_by = auth.uid()
    where id = p_revision_entry_id;
  end if;

  v_saved_id := public.save_overtime_work_revision_l3(
    p_activity_id, p_revision_entry_id, p_overtime_date,
    p_started_at, p_ended_at, p_expected_updated_at
  );

  if p_employee_id <> v_target.employee_id then
    insert into public.overtime_activity_history (
      activity_id, entry_id, event, actor_user_id, previous_status, new_status, reason, notes
    ) values (
      p_activity_id, p_revision_entry_id, 'UPDATED', auth.uid(), v_activity.status, v_activity.status,
      'Pegawai Lembur Administrasi diganti',
      format('Pegawai: %s (%s) → %s (%s).',
        v_target.employee_name_snapshot, v_target.employee_id, v_name, p_employee_id)
    );
  end if;
  return v_saved_id;
end;
$$;

revoke all on function public.save_overtime_administration_revision_employee(
  uuid, uuid, date, timestamptz, timestamptz, timestamptz, uuid
) from public, anon, authenticated;
grant execute on function public.save_overtime_administration_revision_employee(
  uuid, uuid, date, timestamptz, timestamptz, timestamptz, uuid
) to authenticated;
