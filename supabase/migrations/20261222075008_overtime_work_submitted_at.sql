-- Rekap Lembur mengurutkan semua jenis berdasarkan waktu pengajuan yang
-- sebenarnya. RPC WORK sebelumnya belum mengekspos submitted_at.
drop function if exists public.list_overtime_work_l3(uuid, uuid, uuid, date);

create function public.list_overtime_work_l3(
  p_contract_id uuid,
  p_up3_id uuid,
  p_unit_id uuid default null,
  p_period_month date default null
)
returns table (
  activity_id uuid,
  entry_id uuid,
  contract_id uuid,
  up3_id uuid,
  unit_id uuid,
  period_month date,
  overtime_date date,
  work_category text,
  work_title text,
  work_location text,
  description text,
  row_var_span_count integer,
  row_pruning_span_count integer,
  row_felling_20_40_count integer,
  row_felling_41_60_count integer,
  status text,
  participant_employee_id uuid,
  participant_name text,
  started_at timestamptz,
  ended_at timestamptz,
  duration_hours numeric,
  total_amount numeric,
  submission_deadline_at timestamptz,
  submitted_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz,
  rejection_count integer,
  revision_deadline_at timestamptz,
  closure_reason text,
  evidence_mode text,
  entry_approval_status text,
  entry_rejection_count integer,
  entry_revision_deadline_at timestamptz,
  entry_closure_reason text
)
language plpgsql
stable
security definer
set search_path to public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_period_month is not null
     and p_period_month <> date_trunc('month', p_period_month::timestamp)::date then
    raise exception 'Period month must be the first day of a month';
  end if;
  return query
  select
    activity.id,
    entry.id,
    activity.contract_id,
    activity.up3_id,
    activity.unit_id,
    activity.period_month,
    activity.overtime_date,
    activity.work_category,
    activity.work_title,
    activity.work_location,
    activity.description,
    activity.row_var_span_count,
    activity.row_pruning_span_count,
    activity.row_felling_20_40_count,
    activity.row_felling_41_60_count,
    activity.status,
    entry.employee_id,
    entry.employee_name_snapshot,
    entry.participant_started_at,
    entry.participant_ended_at,
    entry.duration_hours_snapshot,
    entry.calculated_amount_snapshot,
    public.resolve_overtime_initial_deadline(
      activity.contract_id,
      activity.up3_id,
      activity.overtime_date,
      statement_timestamp()
    ),
    activity.submitted_at,
    activity.created_at,
    activity.updated_at,
    activity.rejection_count,
    activity.revision_deadline_at,
    activity.closure_reason,
    coalesce(activity.evidence_mode, 'LEGACY_SHARED'),
    entry.approval_status,
    entry.rejection_count,
    entry.revision_deadline_at,
    entry.closure_reason
  from public.overtime_activities activity
  join public.overtime_entries entry on entry.activity_id = activity.id
  where activity.contract_id = p_contract_id
    and activity.up3_id = p_up3_id
    and activity.type = 'WORK'
    and activity.deleted_at is null
    and (p_unit_id is null or activity.unit_id = p_unit_id)
    and (p_period_month is null or activity.period_month = p_period_month)
    and public.auth_can_read_overtime_evidence_scope(
      activity.contract_id,
      activity.up3_id,
      activity.unit_id
    )
  order by activity.started_at desc, activity.id, entry.participant_started_at;
end;
$$;

revoke all on function public.list_overtime_work_l3(uuid, uuid, uuid, date)
  from public, anon, authenticated;
grant execute on function public.list_overtime_work_l3(uuid, uuid, uuid, date)
  to authenticated;

comment on function public.list_overtime_work_l3(uuid, uuid, uuid, date)
  is 'Lists readable WORK overtime participants, including the actual submission timestamp for recap ordering.';
