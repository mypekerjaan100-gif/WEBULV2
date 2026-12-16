-- Foto inspeksi alat dan kendaraan November 2026 adalah data uji coba yang
-- sudah dicadangkan ke komputer lokal. Objek penyimpanannya sudah dihapus;
-- migrasi ini hanya membersihkan referensi path tanpa menghapus catatan
-- inspeksi, riwayat kasus, atau data bulan lain.
alter table public.ops_tool_inspections disable trigger trg_ops_tool_inspections_guard;
alter table public.ops_vehicle_inspections disable trigger trg_ops_vehicle_inspections_guard;

do $$
declare
  v_tool integer;
  v_vehicle integer;
begin
  update public.ops_tool_inspections
  set photo_paths='[]'::jsonb
  where period_month=date '2026-11-01'
    and jsonb_array_length(photo_paths)>0;
  get diagnostics v_tool=row_count;

  update public.ops_vehicle_inspections
  set photo_paths='{}'::jsonb
  where period_month=date '2026-11-01'
    and photo_paths<>'{}'::jsonb;
  get diagnostics v_vehicle=row_count;

  if v_tool<>459 or v_vehicle<>18 then
    raise exception 'Unexpected November cleanup counts: tool=%, vehicle=%',v_tool,v_vehicle;
  end if;
end
$$;

alter table public.ops_tool_inspections enable trigger trg_ops_tool_inspections_guard;
alter table public.ops_vehicle_inspections enable trigger trg_ops_vehicle_inspections_guard;
