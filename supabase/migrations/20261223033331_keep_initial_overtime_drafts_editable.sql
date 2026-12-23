-- Draf awal tetap dapat dibuka untuk mengganti tanggal lembur yang sudah
-- melewati batas. Deadline tetap ditegakkan saat Simpan/Ajukan memakai
-- tanggal baru; hanya revisi terkirim yang tetap dapat kedaluwarsa.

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
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  -- Dipertahankan sebagai no-op untuk kompatibilitas klien lama.
  return 0;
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

-- Pulihkan hanya Lembur Pekerjaan yang belum pernah diajukan dan seluruh
-- entry-nya masih DRAFT. Status final/revisi dan data yang pernah dikirim
-- tidak disentuh.
alter table public.overtime_activities
  disable trigger trg_overtime_activity_initial_deadline_l6;

update public.overtime_activities activity
set status = 'DRAFT',
    closure_reason = null,
    closed_at = null,
    closed_by = null
where activity.type = 'WORK'
  and activity.status = 'CLOSED'
  and activity.closure_reason = 'EXPIRED'
  and activity.deleted_at is null
  and coalesce(activity.submission_count, 0) = 0
  and exists (
    select 1
    from public.overtime_entries entry
    where entry.activity_id = activity.id
  )
  and not exists (
    select 1
    from public.overtime_entries entry
    where entry.activity_id = activity.id
      and entry.approval_status <> 'DRAFT'
  );

alter table public.overtime_activities
  enable trigger trg_overtime_activity_initial_deadline_l6;

revoke all on function public.expire_overtime_initial_drafts_l6(uuid, uuid, uuid)
  from public, anon, authenticated;
revoke all on function public.expire_overtime_initial_drafts_l5(uuid, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.expire_overtime_initial_drafts_l6(uuid, uuid, uuid)
  to authenticated;
grant execute on function public.expire_overtime_initial_drafts_l5(uuid, uuid, uuid)
  to authenticated;

comment on function public.expire_overtime_initial_drafts_l6(uuid, uuid, uuid)
  is 'Compatibility no-op: initial drafts remain editable so users can replace an expired overtime date.';
comment on function public.expire_overtime_initial_drafts_l5(uuid, uuid, uuid)
  is 'Backward-compatible alias for the initial-draft expiration no-op.';
