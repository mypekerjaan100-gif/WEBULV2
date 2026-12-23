-- Saat tanggal draf lama sudah lewat, update harus dinilai memakai tanggal
-- baru. Pemeriksaan OLD sebelumnya membuat perubahan tanggal valid selalu
-- ditolak sebelum nilai baru sempat disimpan.
create or replace function public.enforce_overtime_initial_deadline_l6()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_as_of timestamptz := clock_timestamp();
  v_deadline timestamptz;
  v_effective_submission_days integer;
begin
  if tg_op = 'UPDATE'
     and current_setting('overtime.time_correction_activity', true) = old.id::text
     and public.auth_is_super_admin()
     and new.status is not distinct from old.status
     and new.submission_count is not distinct from old.submission_count then
    return new;
  end if;

  if new.status = 'DRAFT' and coalesce(new.submission_count, 0) = 0 then
    select config.effective_submission_days
    into v_effective_submission_days
    from public.resolve_overtime_initial_deadline_config(
      new.contract_id,
      new.up3_id,
      v_as_of
    ) config;

    v_deadline := public.resolve_overtime_initial_deadline(
      new.contract_id,
      new.up3_id,
      new.overtime_date,
      v_as_of
    );

    if v_as_of > v_deadline then
      raise exception 'Batas pengajuan telah lewat. Pilih tanggal lembur yang masih berada dalam batas H+%.',
        v_effective_submission_days;
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_overtime_initial_deadline_l6()
  from public, anon, authenticated;

comment on function public.enforce_overtime_initial_deadline_l6()
  is 'Validates initial DRAFT writes against the incoming overtime date, allowing an expired old date to be replaced by a valid new date.';
