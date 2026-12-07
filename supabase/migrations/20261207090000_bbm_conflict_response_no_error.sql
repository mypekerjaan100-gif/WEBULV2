-- Konflik revisi adalah kondisi bisnis yang wajar, bukan kegagalan server.
-- Kembalikan marker konflik agar client berhenti/reload tanpa menghasilkan
-- ribuan ERROR PostgreSQL ketika request lama diulang oleh browser.
create or replace function public.ops_save_bbm_sheet(
  p_vehicle_id uuid,
  p_month date,
  p_expected_revision integer,
  p_initial_odometer numeric,
  p_rows jsonb,
  p_details jsonb
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v public.ops_prescribed_vehicles;
  l public.bbm_vehicle_ledgers;
  r jsonb;
  b jsonb;
  d date;
  e numeric;
  liters numeric;
  price numeric;
  seq record;
  prior numeric;
begin
  if not bbm_private.can_access(p_vehicle_id,true) then
    raise exception 'Hanya Admin ULP dapat mengisi laporan ULP sendiri' using errcode='42501';
  end if;
  select * into v from public.ops_prescribed_vehicles where id=p_vehicle_id for update;
  if p_month is null or not isfinite(p_month) or extract(day from p_month)<>1
    or p_month<v.effective_month or (v.end_month is not null and p_month>=v.end_month)
    or p_month>date_trunc('month',now() at time zone 'Asia/Pontianak')::date
    or nullif(trim(v.plate_display),'') is null then
    raise exception 'Periode atau nopol kendaraan tidak valid';
  end if;
  select * into l from public.bbm_vehicle_ledgers where vehicle_id=p_vehicle_id;
  if p_expected_revision is distinct from coalesce(l.revision,0) then
    return public.ops_get_bbm_sheet(p_vehicle_id,p_month)
      || jsonb_build_object(
        '_conflict', true,
        '_conflict_message', 'Laporan berubah di sesi lain. Salin koreksi Anda lalu muat ulang data terbaru.'
      );
  end if;
  if p_rows is null or jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows)>31
    or p_details is null or jsonb_typeof(p_details)<>'object' or octet_length(p_details::text)>20000
  then raise exception 'Format laporan tidak valid'; end if;
  if l.vehicle_id is null then
    if p_initial_odometer is null or p_initial_odometer<0 or p_initial_odometer>=100000000 or jsonb_array_length(p_rows)=0 then
      raise exception 'Isi stand awal pertama dan catatan harian';
    end if;
    insert into public.bbm_vehicle_ledgers(vehicle_id,initial_odometer,updated_by)
    values(p_vehicle_id,p_initial_odometer,auth.uid()) returning * into l;
  end if;
  if exists(
    select 1 from public.bbm_daily_records x
    where x.vehicle_id=p_vehicle_id
      and x.record_date>=p_month and x.record_date<p_month+interval '1 month'
      and not exists(select 1 from jsonb_array_elements(p_rows) y where (y->>'date')::date=x.record_date)
  ) then raise exception 'Catatan tersimpan tidak boleh dihapus; koreksi nilainya'; end if;
  if (select count(*)<>count(distinct x->>'date') from jsonb_array_elements(p_rows) x) then
    raise exception 'Tanggal ganda';
  end if;
  for r in select value from jsonb_array_elements(p_rows) loop
    d:=(r->>'date')::date;
    e:=(r->>'end')::numeric;
    if d is null or d<p_month or d>=p_month+interval '1 month' or d>(now() at time zone 'Asia/Pontianak')::date
      or e is null or e<0 or e>=100000000 or e<>round(e,1)
      or jsonb_typeof(r->'purchases') is distinct from 'array' or jsonb_array_length(r->'purchases')>10
    then raise exception 'Catatan harian tidak valid'; end if;
    perform bbm_private.check_photo(r->>'photo',p_vehicle_id,d,'odometer');
    for b in select value from jsonb_array_elements(r->'purchases') loop
      liters:=(b->>'liters')::numeric;
      price:=(b->>'price')::numeric;
      if liters is null or liters<=0 or liters>10000 or liters<>round(liters,3)
        or price is null or price<=0 or price>1000000 or price<>round(price,2)
        or coalesce(b->>'fuel','') not in ('Pertalite','Pertamax','Pertamax Turbo','Solar','Dexlite','Pertamina Dex','Premium')
        or length(coalesce(b->>'place',''))>200
      then raise exception 'Jenis BBM, liter, atau harga satuan tidak valid pada %',d; end if;
      perform bbm_private.check_photo(b->>'photo',p_vehicle_id,d,'receipt');
    end loop;
    insert into public.bbm_daily_records(vehicle_id,record_date,end_odometer,odometer_photo,purchases)
    values(p_vehicle_id,d,e,r->>'photo',r->'purchases')
    on conflict(vehicle_id,record_date) do update set
      end_odometer=excluded.end_odometer,
      odometer_photo=excluded.odometer_photo,
      purchases=excluded.purchases;
  end loop;
  prior:=l.initial_odometer;
  for seq in
    select record_date,end_odometer
    from public.bbm_daily_records
    where vehicle_id=p_vehicle_id
    order by record_date
  loop
    if seq.end_odometer<prior then
      raise exception 'Odometer mundur pada %. Periksa catatan sebelumnya/berikutnya.',seq.record_date;
    end if;
    prior:=seq.end_odometer;
  end loop;
  insert into public.bbm_monthly_details(vehicle_id,month,details)
  values(p_vehicle_id,p_month,p_details)
  on conflict(vehicle_id,month) do update set details=excluded.details;
  update public.bbm_vehicle_ledgers
  set revision=coalesce(p_expected_revision,0)+1,updated_at=now(),updated_by=auth.uid()
  where vehicle_id=p_vehicle_id;
  return public.ops_get_bbm_sheet(p_vehicle_id,p_month);
end $$;

revoke all on function public.ops_save_bbm_sheet(uuid,date,integer,numeric,jsonb,jsonb) from public,anon;
grant execute on function public.ops_save_bbm_sheet(uuid,date,integer,numeric,jsonb,jsonb) to authenticated;
