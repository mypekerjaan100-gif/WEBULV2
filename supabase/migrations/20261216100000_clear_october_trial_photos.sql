-- Foto inspeksi alat dan kendaraan Oktober 2026 adalah data masa percobaan.
-- Objek penyimpanannya sudah dihapus; migrasi ini membersihkan referensi path
-- agar tidak ada tautan foto rusak, tanpa menghapus catatan inspeksi/riwayat.
alter table public.ops_tool_inspections
  drop constraint if exists ops_tool_inspections_photo_paths_check;
alter table public.ops_tool_inspections
  add constraint ops_tool_inspections_photo_paths_check check (
    jsonb_typeof(photo_paths) = 'array'
    and jsonb_array_length(photo_paths) between 0 and 5
  );

alter table public.ops_tool_issues
  drop constraint if exists ops_tool_issues_handover_photo_paths_check;
alter table public.ops_tool_issues
  add constraint ops_tool_issues_handover_photo_paths_check check (
    handover_photo_paths is null
    or (
      jsonb_typeof(handover_photo_paths) = 'array'
      and jsonb_array_length(handover_photo_paths) between 0 and 5
    )
  );

create or replace function public.ops_vehicle_inspection_photos_object_valid(p_paths jsonb)
returns boolean
language plpgsql immutable set search_path='public','pg_temp' as $$
declare
  v_keys constant text[] := array['SIDE_RIGHT', 'SIDE_LEFT', 'FRONT', 'REAR'];
  v_key text;
  v_path text;
begin
  if jsonb_typeof(p_paths) is distinct from 'object' then return false; end if;
  if p_paths = '{}'::jsonb then return true; end if;
  if (select count(*) from jsonb_object_keys(p_paths) k) <> 4 then return false; end if;
  foreach v_key in array v_keys loop
    v_path := btrim(p_paths ->> v_key);
    if v_path is null or v_path = '' or v_path like '%..%' then return false; end if;
  end loop;
  return true;
end;
$$;

alter table public.ops_tool_inspections disable trigger trg_ops_tool_inspections_guard;
alter table public.ops_vehicle_inspections disable trigger trg_ops_vehicle_inspections_guard;
alter table public.ops_tool_issues disable trigger trg_ops_tool_issues_guard;

do $$
declare
  v_tool integer;
  v_vehicle integer;
  v_issue integer;
begin
  update public.ops_tool_inspections
  set photo_paths='[]'::jsonb
  where period_month=date '2026-10-01';
  get diagnostics v_tool=row_count;

  update public.ops_vehicle_inspections
  set photo_paths='{}'::jsonb
  where period_month=date '2026-10-01';
  get diagnostics v_vehicle=row_count;

  update public.ops_tool_issues i
  set handover_photo_paths='[]'::jsonb
  from public.ops_tool_inspections ins
  where ins.id=i.inspection_id
    and ins.period_month=date '2026-10-01'
    and i.handover_photo_paths is not null
    and jsonb_array_length(i.handover_photo_paths)>0;
  get diagnostics v_issue=row_count;

  if v_tool<>1 or v_vehicle<>1 or v_issue<>1 then
    raise exception 'Unexpected October cleanup counts: tool=%, vehicle=%, issue=%',
      v_tool,v_vehicle,v_issue;
  end if;
end
$$;

alter table public.ops_tool_inspections enable trigger trg_ops_tool_inspections_guard;
alter table public.ops_vehicle_inspections enable trigger trg_ops_vehicle_inspections_guard;
alter table public.ops_tool_issues enable trigger trg_ops_tool_issues_guard;
