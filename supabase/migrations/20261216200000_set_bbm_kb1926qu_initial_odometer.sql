-- Koreksi Stand Awal BBM Desember 2026 untuk kendaraan KB 1926 QU
-- (ULP Bengkayang) dari 65,9 menjadi 65.881 km.
-- Ledger ini belum memiliki catatan sebelum Desember 2026. Catatan harian,
-- pembelian, bukti foto, dan detail bulanan tidak diubah.

do $$
declare
  v_vehicle_id uuid := '723f9db2-569f-46f4-9562-d216d8d35208';
  v_updated integer;
begin
  if exists (
    select 1
    from public.bbm_daily_records
    where vehicle_id = v_vehicle_id
      and record_date < date '2026-12-01'
  ) then
    raise exception 'Koreksi dibatalkan: sudah ada catatan BBM sebelum Desember 2026';
  end if;

  if not exists (
    select 1
    from public.bbm_vehicles
    where id = v_vehicle_id
      and plate_normalized = 'KB1926QU'
      and ulp_id = '8ed742ef-288f-47c8-97e2-894365ef3c7f'
  ) then
    raise exception 'Kendaraan KB 1926 QU pada ULP Bengkayang tidak ditemukan';
  end if;

  update public.bbm_vehicle_ledgers
  set initial_odometer = 65881,
      revision = revision + 1,
      updated_at = now()
  where vehicle_id = v_vehicle_id
    and initial_odometer = 65.9;

  get diagnostics v_updated = row_count;
  if v_updated <> 1 then
    raise exception 'Ledger BBM KB 1926 QU tidak ditemukan atau nilai awal sudah berubah';
  end if;
end $$;
