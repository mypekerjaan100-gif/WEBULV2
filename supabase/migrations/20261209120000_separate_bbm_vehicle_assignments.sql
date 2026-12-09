-- BBM tetap memakai master template/jenis/penugasan kendaraan operasional,
-- tetapi masa berlaku dan penempatannya dikelola mandiri oleh Admin ULP.
-- ID kendaraan lama dipertahankan agar seluruh ledger, laporan, dan bukti
-- tetap terhubung tanpa migrasi data historis.

create table public.bbm_vehicles (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null,
  up3_id uuid not null,
  ulp_id uuid not null references public.organization_units(id) on delete restrict,
  template_id uuid not null references public.ops_equipment_templates(id) on delete restrict,
  location_id uuid references public.locations(id) on delete restrict,
  label text not null check (length(btrim(label)) between 1 and 200),
  plate_display text,
  plate_normalized text,
  effective_month date not null check (isfinite(effective_month) and extract(day from effective_month)=1),
  end_month date check (isfinite(end_month) and extract(day from end_month)=1 and end_month>effective_month),
  revision integer not null default 1 check (revision>0),
  source_prescribed_vehicle_id uuid unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users(id),
  updated_by uuid references auth.users(id),
  foreign key (contract_id,up3_id) references public.contract_up3_scopes(contract_id,up3_id) on delete restrict,
  constraint bbm_vehicles_plate_pair check (
    (plate_display is null and plate_normalized is null)
    or (
      plate_display is not null and plate_normalized is not null
      and length(plate_normalized) between 2 and 12
      and plate_normalized=regexp_replace(upper(plate_display),'[^A-Z0-9]+','','g')
    )
  ),
  exclude using gist (
    plate_normalized with =,
    daterange(effective_month,end_month,'[)') with &&
  ) where (plate_normalized is not null)
);

insert into public.bbm_vehicles(
  id,contract_id,up3_id,ulp_id,template_id,location_id,label,
  plate_display,plate_normalized,effective_month,end_month,revision,
  source_prescribed_vehicle_id,created_at,updated_at,created_by,updated_by
)
select
  id,contract_id,up3_id,ulp_id,template_id,location_id,label,
  plate_display,plate_normalized,effective_month,end_month,revision,
  id,created_at,updated_at,created_by,updated_by
from public.ops_prescribed_vehicles;

alter table public.bbm_vehicle_ledgers
  drop constraint bbm_vehicle_ledgers_vehicle_id_fkey,
  add constraint bbm_vehicle_ledgers_vehicle_id_fkey
    foreign key(vehicle_id) references public.bbm_vehicles(id) on delete restrict;

alter table public.bbm_vehicles enable row level security;
revoke all on table public.bbm_vehicles from public,anon,authenticated;

create index bbm_vehicles_scope_period
  on public.bbm_vehicles(contract_id,up3_id,ulp_id,effective_month,end_month);
create index bbm_vehicles_template on public.bbm_vehicles(template_id);
create index bbm_vehicles_location on public.bbm_vehicles(location_id);

create or replace function bbm_private.can_manage_ulp(
  p_contract_id uuid,p_up3_id uuid,p_ulp_id uuid
)
returns boolean language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and (
    public.auth_is_super_admin()
    or exists (
      select 1 from public.contract_memberships m
      where m.user_id=auth.uid()
        and m.contract_id=p_contract_id
        and m.operational_up3_id=p_up3_id
        and m.operational_unit_id=p_ulp_id
        and m.contract_role='ADMIN_ULP'
        and m.status='ACTIVE'
        and m.effective_from<=current_date
        and (m.effective_to is null or m.effective_to>current_date)
    )
  );
$$;
revoke all on function bbm_private.can_manage_ulp(uuid,uuid,uuid) from public;
grant execute on function bbm_private.can_manage_ulp(uuid,uuid,uuid) to authenticated;

create or replace function bbm_private.can_access(p_vehicle uuid,p_write boolean default false)
returns boolean language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and exists (
    select 1 from public.bbm_vehicles v
    where v.id=p_vehicle and (
      (not p_write and public.auth_is_super_admin())
      or (p_write and bbm_private.can_manage_ulp(v.contract_id,v.up3_id,v.ulp_id))
      or exists (
        select 1 from public.contract_memberships m
        where m.user_id=auth.uid() and m.contract_id=v.contract_id
          and m.operational_up3_id=v.up3_id and m.status='ACTIVE'
          and m.effective_from<=current_date and (m.effective_to is null or m.effective_to>current_date)
          and not p_write
          and (
            (m.contract_role='ADMIN_ULP' and m.operational_unit_id=v.ulp_id)
            or m.contract_role='ADMIN_UP3'
          )
      )
    )
  );
$$;

create or replace function public.ops_list_bbm_vehicles(p_contract_id uuid,p_up3_id uuid,p_month date)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object(
   'id',v.id,'ulp_id',v.ulp_id,'label',v.label,'plate_display',v.plate_display,
   'location_id',v.location_id,'location_name',ln.name,'location_type',l.type,
   'can_write',bbm_private.can_access(v.id,true)) order by v.ulp_id,v.plate_display),'[]')
 from public.bbm_vehicles v
 left join public.locations l on l.id=v.location_id and l.contract_id=v.contract_id and l.up3_id=v.up3_id
 left join lateral (
   select h.name from public.location_name_history h
   where h.location_id=v.location_id and h.effective_from<=public.ops_business_today()
     and (h.effective_to is null or h.effective_to>public.ops_business_today())
   order by h.effective_from desc limit 1
 ) ln on true
 where v.contract_id=p_contract_id and v.up3_id=p_up3_id
   and v.effective_month<=p_month and (v.end_month is null or v.end_month>p_month)
   and bbm_private.can_access(v.id);
$$;

create function public.bbm_list_vehicle_management(
  p_contract_id uuid,p_up3_id uuid,p_ulp_id uuid
)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  if not bbm_private.can_manage_ulp(p_contract_id,p_up3_id,p_ulp_id) then
    raise exception 'Tidak berwenang mengelola kendaraan BBM ULP ini' using errcode='42501';
  end if;
  select jsonb_build_object(
    'vehicles',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',v.id,'template_id',v.template_id,'location_id',v.location_id,
        'label',v.label,'plate_display',v.plate_display,
        'effective_month',v.effective_month,'end_month',v.end_month,'revision',v.revision,
        'template_name',t.template_name,'location_name',ln.name,'location_type',l.type
      ) order by v.end_month nulls first,v.plate_display,v.effective_month)
      from public.bbm_vehicles v
      join public.ops_equipment_templates t on t.id=v.template_id
      left join public.locations l on l.id=v.location_id
      left join lateral (
        select h.name from public.location_name_history h
        where h.location_id=v.location_id and h.effective_from<=public.ops_business_today()
          and (h.effective_to is null or h.effective_to>public.ops_business_today())
        order by h.effective_from desc limit 1
      ) ln on true
      where v.contract_id=p_contract_id and v.up3_id=p_up3_id and v.ulp_id=p_ulp_id
    ),'[]'::jsonb),
    'templates',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',t.id,'name',t.template_name,
        'type',coalesce(nullif(btrim(t.vehicle_type_name),''),vt.name),
        'assignment',coalesce(nullif(btrim(t.assignment_name),''),a.name),
        'variant',t.vehicle_variant
      ) order by t.template_name)
      from public.ops_equipment_templates t
      left join public.ops_vehicle_types vt on vt.id=t.vehicle_type_id
      left join public.ops_vehicle_assignments a on a.id=t.assignment_id
      where t.contract_id=p_contract_id and t.up3_id=p_up3_id and t.status='Aktif'
    ),'[]'::jsonb),
    'locations',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',l.id,'name',ln.name,'type',l.type
      ) order by case when l.type='UNIT_OFFICE' then 0 else 1 end,l.sort_order,ln.name)
      from public.locations l
      join lateral (
        select h.name from public.location_name_history h
        where h.location_id=l.id and h.effective_from<=public.ops_business_today()
          and (h.effective_to is null or h.effective_to>public.ops_business_today())
        order by h.effective_from desc limit 1
      ) ln on true
      where l.contract_id=p_contract_id and l.up3_id=p_up3_id and l.unit_id=p_ulp_id
        and l.own_status='Aktif' and l.type in ('UNIT_OFFICE','KANTOR_JAGA')
    ),'[]'::jsonb)
  ) into result;
  return result;
end $$;

create function public.bbm_create_vehicle(
  p_contract_id uuid,p_up3_id uuid,p_ulp_id uuid,p_template_id uuid,
  p_location_id uuid,p_plate text,p_effective_month date
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  t public.ops_equipment_templates;
  plate text:=upper(btrim(coalesce(p_plate,'')));
  normalized text;
  type_name text;
  assignment_name text;
  created public.bbm_vehicles;
begin
  if not bbm_private.can_manage_ulp(p_contract_id,p_up3_id,p_ulp_id) then
    raise exception 'Tidak berwenang mengelola kendaraan BBM ULP ini' using errcode='42501';
  end if;
  if p_effective_month is null or not isfinite(p_effective_month) or extract(day from p_effective_month)<>1 then
    raise exception 'Bulan mulai tidak valid';
  end if;
  normalized:=regexp_replace(plate,'[^A-Z0-9]+','','g');
  if length(normalized) not between 2 and 12 then raise exception 'Nomor polisi tidak valid'; end if;
  select * into t from public.ops_equipment_templates
  where id=p_template_id and contract_id=p_contract_id and up3_id=p_up3_id and status='Aktif';
  if not found then raise exception 'Pilih template kendaraan aktif dari Alat dan Kendaraan'; end if;
  if not exists (
    select 1 from public.locations l where l.id=p_location_id
      and l.contract_id=p_contract_id and l.up3_id=p_up3_id and l.unit_id=p_ulp_id
      and l.own_status='Aktif' and l.type in ('UNIT_OFFICE','KANTOR_JAGA')
  ) then raise exception 'Pilih lokasi aktif milik ULP'; end if;
  select coalesce(nullif(btrim(t.vehicle_type_name),''),vt.name),
         coalesce(nullif(btrim(t.assignment_name),''),a.name)
    into type_name,assignment_name
  from public.ops_vehicle_types vt,public.ops_vehicle_assignments a
  where vt.id=t.vehicle_type_id and a.id=t.assignment_id;
  insert into public.bbm_vehicles(
    contract_id,up3_id,ulp_id,template_id,location_id,label,
    plate_display,plate_normalized,effective_month,created_by,updated_by
  ) values (
    p_contract_id,p_up3_id,p_ulp_id,p_template_id,p_location_id,
    concat_ws(' - ',type_name,assignment_name),
    plate,normalized,p_effective_month,auth.uid(),auth.uid()
  ) returning * into created;
  return jsonb_build_object('id',created.id,'revision',created.revision);
exception when exclusion_violation or unique_violation then
  raise exception 'Nopol sudah digunakan pada periode yang bertumpang tindih' using errcode='23P01';
end $$;

create function public.bbm_update_vehicle(
  p_vehicle_id uuid,p_location_id uuid,p_plate text,p_expected_revision integer
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v public.bbm_vehicles;
  plate text:=upper(btrim(coalesce(p_plate,'')));
  normalized text;
begin
  select * into v from public.bbm_vehicles where id=p_vehicle_id for update;
  if not found or not bbm_private.can_manage_ulp(v.contract_id,v.up3_id,v.ulp_id) then
    raise exception 'Tidak berwenang mengelola kendaraan BBM ini' using errcode='42501';
  end if;
  if p_expected_revision is distinct from v.revision then
    raise exception 'Data kendaraan BBM berubah. Muat ulang.' using errcode='40001';
  end if;
  normalized:=regexp_replace(plate,'[^A-Z0-9]+','','g');
  if length(normalized) not between 2 and 12 then raise exception 'Nomor polisi tidak valid'; end if;
  if not exists (
    select 1 from public.locations l where l.id=p_location_id
      and l.contract_id=v.contract_id and l.up3_id=v.up3_id and l.unit_id=v.ulp_id
      and l.own_status='Aktif' and l.type in ('UNIT_OFFICE','KANTOR_JAGA')
  ) then raise exception 'Pilih lokasi aktif milik ULP'; end if;
  update public.bbm_vehicles set
    location_id=p_location_id,plate_display=plate,plate_normalized=normalized,
    revision=revision+1,updated_at=now(),updated_by=auth.uid()
  where id=p_vehicle_id returning * into v;
  return jsonb_build_object('id',v.id,'revision',v.revision);
exception when exclusion_violation or unique_violation then
  raise exception 'Nopol sudah digunakan pada periode yang bertumpang tindih' using errcode='23P01';
end $$;

create function public.bbm_end_vehicle(
  p_vehicle_id uuid,p_end_month date,p_expected_revision integer
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v public.bbm_vehicles;
begin
  select * into v from public.bbm_vehicles where id=p_vehicle_id for update;
  if not found or not bbm_private.can_manage_ulp(v.contract_id,v.up3_id,v.ulp_id) then
    raise exception 'Tidak berwenang mengelola kendaraan BBM ini' using errcode='42501';
  end if;
  if p_expected_revision is distinct from v.revision then
    raise exception 'Data kendaraan BBM berubah. Muat ulang.' using errcode='40001';
  end if;
  if p_end_month is null or not isfinite(p_end_month) or extract(day from p_end_month)<>1 or p_end_month<=v.effective_month then
    raise exception 'Bulan akhir harus setelah bulan mulai';
  end if;
  if exists(select 1 from public.bbm_daily_records d where d.vehicle_id=v.id and d.record_date>=p_end_month)
    or exists(select 1 from public.bbm_monthly_details m where m.vehicle_id=v.id and m.month>=p_end_month)
  then raise exception 'Bulan akhir masih memiliki laporan BBM tersimpan'; end if;
  update public.bbm_vehicles set
    end_month=p_end_month,revision=revision+1,updated_at=now(),updated_by=auth.uid()
  where id=v.id returning * into v;
  return jsonb_build_object('id',v.id,'revision',v.revision,'end_month',v.end_month);
end $$;

-- Pertahankan implementasi/validasi simpan yang sudah aktif, hanya ganti sumber
-- penempatan kendaraannya. Ini mencegah dua salinan logika simpan menyimpang.
do $$
declare definition text;
begin
  definition:=pg_get_functiondef(
    'public.ops_save_bbm_sheet(uuid,date,integer,numeric,jsonb,jsonb)'::regprocedure
  );
  definition:=replace(definition,'public.ops_prescribed_vehicles','public.bbm_vehicles');
  execute definition;
end $$;

revoke all on function public.ops_list_bbm_vehicles(uuid,uuid,date) from public,anon;
revoke all on function public.bbm_list_vehicle_management(uuid,uuid,uuid) from public,anon;
revoke all on function public.bbm_create_vehicle(uuid,uuid,uuid,uuid,uuid,text,date) from public,anon;
revoke all on function public.bbm_update_vehicle(uuid,uuid,text,integer) from public,anon;
revoke all on function public.bbm_end_vehicle(uuid,date,integer) from public,anon;
revoke all on function public.ops_save_bbm_sheet(uuid,date,integer,numeric,jsonb,jsonb) from public,anon;
grant execute on function public.ops_list_bbm_vehicles(uuid,uuid,date) to authenticated;
grant execute on function public.bbm_list_vehicle_management(uuid,uuid,uuid) to authenticated;
grant execute on function public.bbm_create_vehicle(uuid,uuid,uuid,uuid,uuid,text,date) to authenticated;
grant execute on function public.bbm_update_vehicle(uuid,uuid,text,integer) to authenticated;
grant execute on function public.bbm_end_vehicle(uuid,date,integer) to authenticated;
grant execute on function public.ops_save_bbm_sheet(uuid,date,integer,numeric,jsonb,jsonb) to authenticated;
