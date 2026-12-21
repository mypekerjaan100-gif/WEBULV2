-- Lokasi penempatan khusus Jadwal Kehadiran.
-- Override berlaku per pegawai dan periode, tanpa mengubah riwayat Master Pegawai.

create table public.kehadiran_schedule_location_overrides (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null references public.contracts(id) on delete cascade,
  up3_id uuid not null references public.organization_units(id),
  group_key text not null,
  unit_id uuid not null references public.organization_units(id),
  period_month date not null check (extract(day from period_month) = 1),
  employee_id uuid not null references public.employees(id) on delete cascade,
  location_id uuid not null references public.locations(id),
  revision integer not null default 1 check (revision > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users(id),
  updated_by uuid references auth.users(id),
  constraint kehadiran_schedule_location_group_key_shape check (
    group_key in ('up3-admin', 'up3-bs')
    or group_key ~ '^ulp:[0-9a-f-]{36}$'
  ),
  unique (contract_id, up3_id, group_key, period_month, employee_id)
);

create index kehadiran_schedule_location_period_idx
  on public.kehadiran_schedule_location_overrides
  (contract_id, up3_id, period_month, group_key);

alter table public.kehadiran_schedule_location_overrides enable row level security;
revoke all on table public.kehadiran_schedule_location_overrides
  from public, anon, authenticated;

create or replace function public.kehadiran_set_schedule_location(
  p_contract_id uuid,
  p_up3_id uuid,
  p_month date,
  p_group_key text,
  p_employee_id uuid,
  p_location_id uuid,
  p_expected_revision integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_unit_id uuid;
  v_month_end date;
  v_override public.kehadiran_schedule_location_overrides%rowtype;
  v_location_id uuid;
  v_location_name text;
  v_location_type text;
  v_revision integer := 0;
  v_attendance_revision integer;
  v_needs_review boolean := false;
begin
  if auth.uid() is null then
    raise exception 'Sesi pengguna tidak ditemukan' using errcode = '42501';
  end if;
  if p_month is null or extract(day from p_month) <> 1 then
    raise exception 'Periode bulan tidak valid';
  end if;
  if not kehadiran_private.can_manage_group(p_contract_id, p_up3_id, p_group_key) then
    raise exception 'Tidak berwenang mengubah lokasi jadwal kelompok ini'
      using errcode = '42501';
  end if;

  v_unit_id := case
    when p_group_key in ('up3-admin', 'up3-bs') then p_up3_id
    else kehadiran_private.group_unit_id(p_group_key)
  end;
  v_month_end := (p_month + interval '1 month - 1 day')::date;

  if not exists (
    select 1
    from kehadiran_private.group_roster(
      p_contract_id, p_up3_id, p_group_key, p_month
    ) roster
    where roster.employee_id = p_employee_id
  ) then
    raise exception 'Pegawai tidak termasuk kelompok pada periode ini';
  end if;

  if exists (
    select 1
    from public.kehadiran_attendance_sheets attendance
    where attendance.contract_id = p_contract_id
      and attendance.up3_id = p_up3_id
      and attendance.group_key = p_group_key
      and attendance.period_month = p_month
      and attendance.status = 'FINAL'
  ) then
    raise exception 'Absensi sudah final. Buka kembali absensi sebelum mengubah lokasi jadwal.';
  end if;

  if p_location_id is not null and not exists (
    select 1
    from public.locations location
    where location.id = p_location_id
      and location.contract_id = p_contract_id
      and location.up3_id = p_up3_id
      and location.unit_id = v_unit_id
      and location.own_status = 'Aktif'
      and exists (
        select 1
        from public.location_name_history name_history
        where name_history.location_id = location.id
          and name_history.effective_from <= v_month_end
          and (name_history.effective_to is null or name_history.effective_to > v_month_end)
      )
  ) then
    raise exception 'Lokasi tidak tersedia untuk kelompok ini';
  end if;

  select *
  into v_override
  from public.kehadiran_schedule_location_overrides location_override
  where location_override.contract_id = p_contract_id
    and location_override.up3_id = p_up3_id
    and location_override.group_key = p_group_key
    and location_override.period_month = p_month
    and location_override.employee_id = p_employee_id
  for update;

  if found then
    if v_override.revision <> coalesce(p_expected_revision, -1) then
      raise exception 'Lokasi jadwal berubah di sesi lain. Muat ulang data terbaru.'
        using errcode = '40001';
    end if;
    if p_location_id is null then
      delete from public.kehadiran_schedule_location_overrides
      where id = v_override.id;
      v_revision := 0;
    else
      update public.kehadiran_schedule_location_overrides
      set location_id = p_location_id,
          revision = revision + 1,
          updated_at = now(),
          updated_by = auth.uid()
      where id = v_override.id
      returning revision into v_revision;
    end if;
  else
    if coalesce(p_expected_revision, -1) <> 0 then
      raise exception 'Lokasi jadwal berubah di sesi lain. Muat ulang data terbaru.'
        using errcode = '40001';
    end if;
    if p_location_id is not null then
      insert into public.kehadiran_schedule_location_overrides (
        contract_id, up3_id, group_key, unit_id, period_month,
        employee_id, location_id, created_by, updated_by
      ) values (
        p_contract_id, p_up3_id, p_group_key, v_unit_id, p_month,
        p_employee_id, p_location_id, auth.uid(), auth.uid()
      )
      returning revision into v_revision;
    end if;
  end if;

  if p_location_id is not null then
    select location.id, name_history.name, location.type
    into v_location_id, v_location_name, v_location_type
    from public.locations location
    join public.location_name_history name_history
      on name_history.location_id = location.id
     and name_history.effective_from <= v_month_end
     and (name_history.effective_to is null or name_history.effective_to > v_month_end)
    where location.id = p_location_id
    order by name_history.effective_from desc
    limit 1;
  else
    select location.id, name_history.name, location.type
    into v_location_id, v_location_name, v_location_type
    from public.employee_work_location_history work_history
    join public.locations location on location.id = work_history.location_id
    join public.location_name_history name_history
      on name_history.location_id = location.id
     and name_history.effective_from <= v_month_end
     and (name_history.effective_to is null or name_history.effective_to > v_month_end)
    where work_history.employee_id = p_employee_id
      and work_history.effective_from <= v_month_end
      and (work_history.effective_to is null or work_history.effective_to > v_month_end)
    order by work_history.effective_from desc, name_history.effective_from desc
    limit 1;
  end if;

  if exists (
    select 1
    from public.kehadiran_schedule_sheets schedule
    where schedule.contract_id = p_contract_id
      and schedule.up3_id = p_up3_id
      and schedule.group_key = p_group_key
      and schedule.period_month = p_month
      and schedule.status = 'PUBLISHED'
  ) then
    update public.kehadiran_attendance_sheets attendance
    set needs_review = true,
        revision = revision + 1,
        updated_at = now(),
        updated_by = auth.uid()
    where attendance.contract_id = p_contract_id
      and attendance.up3_id = p_up3_id
      and attendance.group_key = p_group_key
      and attendance.period_month = p_month
      and attendance.status <> 'FINAL'
    returning revision, needs_review
    into v_attendance_revision, v_needs_review;
  end if;

  return jsonb_build_object(
    'location_id', v_location_id,
    'location_name', v_location_name,
    'location_type', v_location_type,
    'location_source', case when p_location_id is null then 'MASTER' else 'OVERRIDE' end,
    'revision', v_revision,
    'attendance_revision', v_attendance_revision,
    'needs_review', v_needs_review
  );
end;
$$;

revoke all on function public.kehadiran_set_schedule_location(
  uuid, uuid, date, text, uuid, uuid, integer
) from public, anon;
grant execute on function public.kehadiran_set_schedule_location(
  uuid, uuid, date, text, uuid, uuid, integer
) to authenticated;

create or replace function public.kehadiran_get_month(
  p_contract_id uuid,
  p_up3_id uuid,
  p_month date
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_payload jsonb;
  v_month_end date;
begin
  v_payload := public.kehadiran_get_month_without_locations(
    p_contract_id,
    p_up3_id,
    p_month
  );
  v_month_end := (p_month + interval '1 month - 1 day')::date;

  select jsonb_set(
    v_payload,
    '{groups}',
    coalesce(
      jsonb_agg(
        g.item || jsonb_build_object(
          'employees', coalesce(group_employees.items, '[]'::jsonb),
          'location_options', coalesce(group_locations.items, '[]'::jsonb)
        )
        order by g.ordinality
      ),
      '[]'::jsonb
    )
  )
  into v_payload
  from jsonb_array_elements(coalesce(v_payload->'groups', '[]'::jsonb))
    with ordinality as g(item, ordinality)
  left join lateral (
    select jsonb_agg(
      e.item || jsonb_build_object(
        'work_location_id', coalesce(location_override.location_id, master_location.location_id),
        'work_location_name', coalesce(override_name.name, master_location.location_name),
        'work_location_type', coalesce(override_location.type, master_location.location_type),
        'work_location_source', case when location_override.id is null then 'MASTER' else 'OVERRIDE' end,
        'work_location_revision', coalesce(location_override.revision, 0),
        'master_work_location_name', master_location.location_name,
        'master_work_location_type', master_location.location_type
      )
      order by e.ordinality
    ) as items
    from jsonb_array_elements(coalesce(g.item->'employees', '[]'::jsonb))
      with ordinality as e(item, ordinality)
    left join public.kehadiran_schedule_location_overrides location_override
      on location_override.contract_id = p_contract_id
     and location_override.up3_id = p_up3_id
     and location_override.group_key = g.item->>'group_key'
     and location_override.period_month = p_month
     and location_override.employee_id = (e.item->>'employee_id')::uuid
    left join public.locations override_location
      on override_location.id = location_override.location_id
    left join lateral (
      select name_history.name
      from public.location_name_history name_history
      where name_history.location_id = override_location.id
        and name_history.effective_from <= v_month_end
        and (name_history.effective_to is null or name_history.effective_to > v_month_end)
      order by name_history.effective_from desc
      limit 1
    ) override_name on true
    left join lateral (
      select
        location.id as location_id,
        name_history.name as location_name,
        location.type as location_type
      from public.employee_work_location_history work_history
      join public.locations location on location.id = work_history.location_id
      join public.location_name_history name_history
        on name_history.location_id = location.id
       and name_history.effective_from <= v_month_end
       and (name_history.effective_to is null or name_history.effective_to > v_month_end)
      where work_history.employee_id = (e.item->>'employee_id')::uuid
        and work_history.effective_from <= v_month_end
        and (work_history.effective_to is null or work_history.effective_to > v_month_end)
      order by work_history.effective_from desc, name_history.effective_from desc
      limit 1
    ) master_location on true
  ) group_employees on true
  left join lateral (
    select jsonb_agg(jsonb_build_object(
      'location_id', location.id,
      'location_name', name_history.name,
      'location_type', location.type
    ) order by
      case when location.type = 'UNIT_OFFICE' then 0 else 1 end,
      name_history.name
    ) as items
    from public.locations location
    join public.location_name_history name_history
      on name_history.location_id = location.id
     and name_history.effective_from <= v_month_end
     and (name_history.effective_to is null or name_history.effective_to > v_month_end)
    where location.contract_id = p_contract_id
      and location.up3_id = p_up3_id
      and location.unit_id = coalesce((g.item->>'unit_id')::uuid, p_up3_id)
      and location.own_status = 'Aktif'
  ) group_locations on true;

  return v_payload;
end;
$$;

revoke all on function public.kehadiran_get_month(uuid, uuid, date)
  from public, anon;
grant execute on function public.kehadiran_get_month(uuid, uuid, date)
  to authenticated;
