-- November 2026 adalah periode implementasi contoh. Arsipkan hanya issue
-- terbuka dari periode tersebut; inspeksi dan foto sumber tetap disimpan.
alter table public.ops_tool_issues
  add column if not exists archived_at timestamptz,
  add column if not exists archived_by uuid references auth.users(id),
  add column if not exists archive_reason text;

alter table public.ops_tool_issues
  drop constraint ops_tool_issues_status_check,
  drop constraint ops_tool_issues_check;

alter table public.ops_tool_issues
  add constraint ops_tool_issues_status_check
    check(status in ('OPEN','RESOLVED','ARCHIVED')),
  add constraint ops_tool_issues_lifecycle_check check (
    (
      status='OPEN'
      and resolved_at is null and resolved_by is null
      and replacement_asset_id is null and handover_photo_paths is null
      and archived_at is null and archived_by is null and archive_reason is null
    )
    or (
      status='RESOLVED'
      and resolved_at is not null and resolved_by is not null
      and replacement_asset_id is not null and handover_photo_paths is not null
      and archived_at is null and archived_by is null and archive_reason is null
    )
    or (
      status='ARCHIVED'
      and resolved_at is null and resolved_by is null
      and replacement_asset_id is null and handover_photo_paths is null
      and archived_at is not null
      and length(btrim(coalesce(archive_reason,''))) between 1 and 500
    )
  );

comment on column public.ops_tool_issues.archive_reason is
  'Audit reason for hidden non-production trial issues; archived rows and evidence remain stored.';

do $$
declare target_count integer;
begin
  select count(*) into target_count
  from public.ops_tool_issues i
  join public.ops_tool_inspections inspection on inspection.id=i.inspection_id
  where i.status='OPEN' and inspection.period_month=date '2026-11-01';
  if target_count<>14 then
    raise exception 'Expected 14 open November trial issues, found %',target_count;
  end if;
end
$$;

alter table public.ops_tool_issues disable trigger trg_ops_tool_issues_guard;

update public.ops_tool_issues i
set status='ARCHIVED',
    archived_at=now(),
    archived_by=null,
    archive_reason='Data uji coba implementasi November 2026'
from public.ops_tool_inspections inspection
where inspection.id=i.inspection_id
  and inspection.period_month=date '2026-11-01'
  and i.status='OPEN';

alter table public.ops_tool_issues enable trigger trg_ops_tool_issues_guard;

do $$
declare archived_count integer;
begin
  select count(*) into archived_count
  from public.ops_tool_issues i
  join public.ops_tool_inspections inspection on inspection.id=i.inspection_id
  where i.status='ARCHIVED'
    and inspection.period_month=date '2026-11-01'
    and i.archive_reason='Data uji coba implementasi November 2026';
  if archived_count<>14 then
    raise exception 'November trial archive incomplete: % rows',archived_count;
  end if;
end
$$;

create index if not exists ops_tool_issues_archived
  on public.ops_tool_issues(contract_id,up3_id,ulp_id,archived_at)
  where status='ARCHIVED';
