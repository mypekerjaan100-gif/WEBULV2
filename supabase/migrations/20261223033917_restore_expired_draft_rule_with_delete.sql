-- Kembalikan aturan awal: draf melewati batas ditutup sebagai EXPIRED.
-- Tambahan yang diminta: draf kedaluwarsa yang belum pernah diajukan dapat
-- dihapus oleh pengelola scope-nya.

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

  if tg_op = 'UPDATE'
     and old.status = 'DRAFT'
     and coalesce(old.submission_count, 0) = 0
     and new.status <> 'CLOSED' then
    select config.effective_submission_days
    into v_effective_submission_days
    from public.resolve_overtime_initial_deadline_config(
      old.contract_id,
      old.up3_id,
      v_as_of
    ) config;

    v_deadline := public.resolve_overtime_initial_deadline(
      old.contract_id,
      old.up3_id,
      old.overtime_date,
      v_as_of
    );

    if v_as_of > v_deadline then
      raise exception 'Batas pengajuan telah lewat. Batas efektif H+%. Draft Lembur sudah kedaluwarsa.',
        v_effective_submission_days;
    end if;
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

create or replace function public.expire_overtime_initial_drafts_l6(
  p_contract_id uuid,
  p_up3_id uuid,
  p_unit_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_as_of timestamptz := clock_timestamp();
  v_count integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  with expired as (
    update public.overtime_activities activity
    set status = 'CLOSED',
        closure_reason = 'EXPIRED',
        closed_at = clock_timestamp(),
        closed_by = auth.uid(),
        updated_by = auth.uid()
    where activity.contract_id = p_contract_id
      and activity.up3_id = p_up3_id
      and (p_unit_id is null or activity.unit_id = p_unit_id)
      and activity.status = 'DRAFT'
      and activity.deleted_at is null
      and coalesce(activity.submission_count, 0) = 0
      and v_as_of > public.resolve_overtime_initial_deadline(
        activity.contract_id,
        activity.up3_id,
        activity.overtime_date,
        v_as_of
      )
      and public.auth_can_manage_overtime_scope(
        activity.contract_id,
        activity.up3_id,
        activity.unit_id
      )
    returning activity.id, activity.contract_id, activity.up3_id
  ), history as (
    insert into public.overtime_activity_history (
      activity_id,
      event,
      actor_user_id,
      previous_status,
      new_status,
      reason
    )
    select
      expired.id,
      'CLOSED',
      auth.uid(),
      'DRAFT',
      'CLOSED',
      format(
        'Batas pengajuan awal H+%s telah lewat',
        config.effective_submission_days
      )
    from expired
    cross join lateral public.resolve_overtime_initial_deadline_config(
      expired.contract_id,
      expired.up3_id,
      v_as_of
    ) config
    returning 1
  )
  select count(*) into v_count from history;

  return v_count;
end;
$$;

create or replace function public.expire_overtime_initial_drafts_l5(
  p_contract_id uuid,
  p_up3_id uuid,
  p_unit_id uuid default null
)
returns integer
language sql
security definer
set search_path = ''
as $$
  select public.expire_overtime_initial_drafts_l6(
    p_contract_id,
    p_up3_id,
    p_unit_id
  );
$$;

create or replace function public.soft_delete_overtime_activity(
  p_activity_id uuid,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_activity public.overtime_activities%rowtype;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_is_super_admin boolean := public.auth_is_super_admin();
  v_is_expired_initial boolean;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_activity_id is null then
    raise exception 'Overtime activity is required';
  end if;
  if v_reason = '' then
    raise exception 'Alasan hapus wajib diisi';
  end if;

  select * into v_activity
  from public.overtime_activities
  where id = p_activity_id
  for update;

  if not found or v_activity.deleted_at is not null then
    raise exception 'Overtime activity is not available';
  end if;

  v_is_expired_initial :=
    v_activity.status = 'CLOSED'
    and v_activity.closure_reason = 'EXPIRED'
    and coalesce(v_activity.submission_count, 0) = 0;

  if not v_is_super_admin then
    if not (
      public.auth_can_mutate_overtime_replacement_l2(
        v_activity.contract_id,
        v_activity.up3_id,
        v_activity.unit_id
      )
      or public.auth_can_mutate_overtime_work_l3(
        v_activity.contract_id,
        v_activity.up3_id,
        v_activity.unit_id
      )
    ) then
      raise exception 'Hanya pemilik data pada ULP sendiri yang dapat menghapus'
        using errcode = '42501';
    end if;

    if v_activity.status not in ('DRAFT', 'SUBMITTED', 'CORRECTION_REQUIRED')
       and not v_is_expired_initial then
      raise exception 'Hanya lembur yang belum disetujui atau draf kedaluwarsa yang dapat dihapus';
    end if;

    if exists (
      select 1
      from public.overtime_entries
      where activity_id = p_activity_id
        and approval_status = 'APPROVED'
    ) then
      raise exception 'Sebagian peserta sudah disetujui sehingga data tidak dapat dihapus';
    end if;
  end if;

  update public.overtime_activities
  set deleted_at = clock_timestamp(),
      deleted_by = auth.uid(),
      delete_reason = v_reason,
      updated_by = auth.uid()
  where id = p_activity_id;

  insert into public.overtime_activity_history(
    activity_id,
    event,
    actor_user_id,
    previous_status,
    new_status,
    reason
  ) values (
    p_activity_id,
    'DELETED',
    auth.uid(),
    v_activity.status,
    v_activity.status,
    v_reason
  );

  return p_activity_id;
end;
$$;

create or replace function public.guard_soft_deleted_overtime_activity()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_is_expired_initial boolean;
begin
  if old.deleted_at is not null then
    raise exception 'Overtime activity is not available';
  end if;

  if (new.deleted_at, new.deleted_by, new.delete_reason)
       is distinct from (old.deleted_at, old.deleted_by, old.delete_reason) then
    if auth.uid() is null then
      raise exception 'Authentication required' using errcode = '42501';
    end if;
    if new.deleted_at is null then
      raise exception 'Overtime activity is not available';
    end if;
    if new.deleted_by is null or btrim(coalesce(new.delete_reason, '')) = '' then
      raise exception 'Alasan hapus wajib diisi';
    end if;
    if (new.contract_id, new.up3_id, new.unit_id)
         is distinct from (old.contract_id, old.up3_id, old.unit_id) then
      raise exception 'Data lembur tidak dapat dipindahkan saat dihapus';
    end if;
    if public.auth_is_super_admin() then
      return new;
    end if;
    if not (
      public.auth_can_mutate_overtime_replacement_l2(
        old.contract_id,
        old.up3_id,
        old.unit_id
      )
      or public.auth_can_mutate_overtime_work_l3(
        old.contract_id,
        old.up3_id,
        old.unit_id
      )
    ) then
      raise exception 'Hanya pemilik data pada ULP sendiri yang dapat menghapus'
        using errcode = '42501';
    end if;

    v_is_expired_initial :=
      old.status = 'CLOSED'
      and old.closure_reason = 'EXPIRED'
      and coalesce(old.submission_count, 0) = 0;

    if old.status not in ('DRAFT', 'SUBMITTED', 'CORRECTION_REQUIRED')
       and not v_is_expired_initial then
      raise exception 'Hanya lembur yang belum disetujui atau draf kedaluwarsa yang dapat dihapus';
    end if;
    if exists (
      select 1
      from public.overtime_entries
      where activity_id = old.id
        and approval_status = 'APPROVED'
    ) then
      raise exception 'Sebagian peserta sudah disetujui sehingga data tidak dapat dihapus';
    end if;
  end if;

  return new;
end;
$$;

-- Empat draf WORK yang sempat dipulihkan oleh migrasi sebelumnya dikembalikan
-- ke status kedaluwarsa. Riwayat CLOSED awalnya sudah ada, jadi tidak digandakan.
update public.overtime_activities activity
set status = 'CLOSED',
    closure_reason = 'EXPIRED',
    closed_at = coalesce(activity.closed_at, clock_timestamp())
where activity.status = 'DRAFT'
  and activity.deleted_at is null
  and coalesce(activity.submission_count, 0) = 0
  and clock_timestamp() > public.resolve_overtime_initial_deadline(
    activity.contract_id,
    activity.up3_id,
    activity.overtime_date,
    clock_timestamp()
  )
  and exists (
    select 1
    from public.overtime_activity_history history
    where history.activity_id = activity.id
      and history.previous_status = 'DRAFT'
      and history.new_status = 'CLOSED'
      and history.reason like 'Batas pengajuan awal%'
  );

revoke all on function public.enforce_overtime_initial_deadline_l6()
  from public, anon, authenticated;
revoke all on function public.expire_overtime_initial_drafts_l6(uuid, uuid, uuid)
  from public, anon, authenticated;
revoke all on function public.expire_overtime_initial_drafts_l5(uuid, uuid, uuid)
  from public, anon, authenticated;
revoke all on function public.soft_delete_overtime_activity(uuid, text)
  from public, anon, authenticated;

grant execute on function public.expire_overtime_initial_drafts_l6(uuid, uuid, uuid)
  to authenticated;
grant execute on function public.expire_overtime_initial_drafts_l5(uuid, uuid, uuid)
  to authenticated;
grant execute on function public.soft_delete_overtime_activity(uuid, text)
  to authenticated;

comment on function public.expire_overtime_initial_drafts_l6(uuid, uuid, uuid)
  is 'Closes never-submitted initial drafts after their effective submission deadline.';
comment on function public.soft_delete_overtime_activity(uuid, text)
  is 'Soft-deletes mutable overtime or a never-submitted CLOSED/EXPIRED draft within the caller scope.';
comment on function public.guard_soft_deleted_overtime_activity()
  is 'Guards overtime soft-delete, including never-submitted CLOSED/EXPIRED drafts.';
