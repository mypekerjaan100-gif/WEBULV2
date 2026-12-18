-- Implementasi nyata menu Kehadiran: Jadwal, Absensi (termasuk Pengganti Hari Sama),
-- pengaturan KHK, finalisasi/koreksi dengan alasan, dan audit.
-- Data pegawai dibaca dari Master Pegawai berdasarkan unit/posisi pada bulan periode.

create schema if not exists kehadiran_private;
revoke all on schema kehadiran_private from public, anon, authenticated;

create table public.kehadiran_schedule_sheets (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null references public.contracts(id) on delete cascade,
  up3_id uuid not null references public.organization_units(id),
  group_key text not null,
  unit_id uuid references public.organization_units(id),
  period_month date not null check (extract(day from period_month) = 1),
  status text not null default 'DRAFT' check (status in ('DRAFT', 'PUBLISHED')),
  revision integer not null default 1 check (revision >= 0),
  published_at timestamptz,
  published_by uuid references auth.users(id),
  created_by uuid references auth.users(id),
  updated_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint kehadiran_schedule_group_key_shape check (
    group_key in ('up3-admin', 'up3-bs')
    or group_key ~ '^ulp:[0-9a-f-]{36}$'
  ),
  constraint kehadiran_schedule_group_unit_shape check (
    (group_key in ('up3-admin', 'up3-bs') and unit_id is null)
    or (group_key like 'ulp:%' and unit_id is not null)
  ),
  unique (contract_id, up3_id, group_key, period_month)
);

create table public.kehadiran_schedule_cells (
  sheet_id uuid not null references public.kehadiran_schedule_sheets(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  day smallint not null check (day between 1 and 31),
  code text not null check (code in ('P', 'S', 'M', 'SP', 'L')),
  primary key (sheet_id, employee_id, day)
);

create table public.kehadiran_attendance_sheets (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null references public.contracts(id) on delete cascade,
  up3_id uuid not null references public.organization_units(id),
  group_key text not null,
  unit_id uuid references public.organization_units(id),
  period_month date not null check (extract(day from period_month) = 1),
  status text not null default 'DRAFT' check (status in ('DRAFT', 'FINAL')),
  revision integer not null default 1 check (revision >= 0),
  needs_review boolean not null default false,
  finalized_at timestamptz,
  finalized_by uuid references auth.users(id),
  reopen_reason text,
  created_by uuid references auth.users(id),
  updated_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint kehadiran_attendance_group_key_shape check (
    group_key in ('up3-admin', 'up3-bs')
    or group_key ~ '^ulp:[0-9a-f-]{36}$'
  ),
  constraint kehadiran_attendance_group_unit_shape check (
    (group_key in ('up3-admin', 'up3-bs') and unit_id is null)
    or (group_key like 'ulp:%' and unit_id is not null)
  ),
  unique (contract_id, up3_id, group_key, period_month)
);

create table public.kehadiran_attendance_cells (
  attendance_sheet_id uuid not null references public.kehadiran_attendance_sheets(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  day smallint not null check (day between 1 and 31),
  kind text not null check (kind in ('PRIMARY', 'REPLACEMENT')),
  code text not null,
  primary key (attendance_sheet_id, employee_id, day, kind),
  constraint kehadiran_attendance_code_shape check (
    (kind = 'PRIMARY' and code in ('P', 'S', 'M', 'SP', 'L', 'Sakit', 'Cuti', 'Izin', 'PGC', 'PGI', 'PGS'))
    or (kind = 'REPLACEMENT' and code in ('PGC', 'PGI', 'PGS'))
  )
);

create table public.kehadiran_period_settings (
  contract_id uuid not null references public.contracts(id) on delete cascade,
  up3_id uuid not null references public.organization_units(id),
  period_month date not null check (extract(day from period_month) = 1),
  std_days smallint not null default 22 check (std_days between 1 and 31),
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now(),
  primary key (contract_id, up3_id, period_month)
);

create table public.kehadiran_employee_settings (
  contract_id uuid not null references public.contracts(id) on delete cascade,
  up3_id uuid not null references public.organization_units(id),
  employee_id uuid not null references public.employees(id) on delete cascade,
  shift_hours smallint not null default 8 check (shift_hours between 1 and 24),
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now(),
  primary key (contract_id, up3_id, employee_id)
);

create table public.kehadiran_attendance_history (
  id uuid primary key default gen_random_uuid(),
  attendance_sheet_id uuid not null references public.kehadiran_attendance_sheets(id) on delete cascade,
  actor_id uuid not null references auth.users(id),
  action text not null check (action in ('FINALIZE', 'REOPEN', 'REVIEW_CLEARED')),
  reason text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index kehadiran_attendance_history_sheet_idx
  on public.kehadiran_attendance_history (attendance_sheet_id, created_at);

alter table public.kehadiran_schedule_sheets enable row level security;
alter table public.kehadiran_schedule_cells enable row level security;
alter table public.kehadiran_attendance_sheets enable row level security;
alter table public.kehadiran_attendance_cells enable row level security;
alter table public.kehadiran_period_settings enable row level security;
alter table public.kehadiran_employee_settings enable row level security;
alter table public.kehadiran_attendance_history enable row level security;

-- Semua akses data lewat RPC security definer yang memeriksa scope.
revoke all on public.kehadiran_schedule_sheets, public.kehadiran_schedule_cells,
  public.kehadiran_attendance_sheets, public.kehadiran_attendance_cells,
  public.kehadiran_period_settings, public.kehadiran_employee_settings,
  public.kehadiran_attendance_history from anon, authenticated;

-- ---------- Helper internal ----------

create function kehadiran_private.group_unit_id(p_group_key text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_group_key like 'ulp:%' then
    return split_part(p_group_key, ':', 2)::uuid;
  end if;
  return null;
exception when others then
  return null;
end;
$$;

create function kehadiran_private.is_admin_up3(
  p_contract_id uuid,
  p_up3_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.contract_memberships cm
    join public.contracts c on c.id = cm.contract_id and c.status = 'active'
    join public.contract_up3_scopes cus
      on cus.contract_id = cm.contract_id
     and cus.up3_id = cm.operational_up3_id
     and cus.status = 'Aktif'
    where cm.user_id = auth.uid()
      and cm.status = 'ACTIVE'
      and cm.effective_from <= current_date
      and (cm.effective_to is null or cm.effective_to > current_date)
      and cm.contract_id = p_contract_id
      and cm.operational_up3_id = p_up3_id
      and cm.contract_role = 'ADMIN_UP3'
  );
$$;

create function kehadiran_private.can_read_group(
  p_contract_id uuid,
  p_up3_id uuid,
  p_group_key text
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_unit uuid;
begin
  if auth.uid() is null then return false; end if;
  if public.auth_is_super_admin() then return true; end if;
  if p_group_key in ('up3-admin', 'up3-bs') then
    return kehadiran_private.is_admin_up3(p_contract_id, p_up3_id);
  end if;
  if p_group_key like 'ulp:%' then
    v_unit := kehadiran_private.group_unit_id(p_group_key);
    if v_unit is null or not exists (
      select 1 from public.organization_units ou
      where ou.id = v_unit and ou.type = 'ULP' and ou.parent_id = p_up3_id and ou.own_status = 'Aktif'
    ) then
      return false;
    end if;
    return exists (
      select 1
      from public.contract_memberships cm
      join public.contracts c on c.id = cm.contract_id and c.status = 'active'
      join public.contract_up3_scopes cus
        on cus.contract_id = cm.contract_id
       and cus.up3_id = cm.operational_up3_id
       and cus.status = 'Aktif'
      where cm.user_id = auth.uid()
        and cm.status = 'ACTIVE'
        and cm.effective_from <= current_date
        and (cm.effective_to is null or cm.effective_to > current_date)
        and cm.contract_id = p_contract_id
        and cm.operational_up3_id = p_up3_id
        and (
          cm.contract_role = 'ADMIN_UP3'
          or (cm.contract_role = 'ADMIN_ULP' and cm.operational_unit_id = v_unit)
        )
    );
  end if;
  return false;
end;
$$;

create function kehadiran_private.can_manage_group(
  p_contract_id uuid,
  p_up3_id uuid,
  p_group_key text
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_unit uuid;
begin
  if auth.uid() is null then return false; end if;
  if public.auth_is_super_admin() then return true; end if;
  if p_group_key in ('up3-admin', 'up3-bs') then
    return kehadiran_private.is_admin_up3(p_contract_id, p_up3_id);
  end if;
  if p_group_key like 'ulp:%' then
    v_unit := kehadiran_private.group_unit_id(p_group_key);
    if v_unit is null or not exists (
      select 1 from public.organization_units ou
      where ou.id = v_unit and ou.type = 'ULP' and ou.parent_id = p_up3_id and ou.own_status = 'Aktif'
    ) then
      return false;
    end if;
    return exists (
      select 1
      from public.contract_memberships cm
      join public.contracts c on c.id = cm.contract_id and c.status = 'active'
      join public.contract_up3_scopes cus
        on cus.contract_id = cm.contract_id
       and cus.up3_id = cm.operational_up3_id
       and cus.status = 'Aktif'
      where cm.user_id = auth.uid()
        and cm.status = 'ACTIVE'
        and cm.effective_from <= current_date
        and (cm.effective_to is null or cm.effective_to > current_date)
        and cm.contract_id = p_contract_id
        and cm.operational_up3_id = p_up3_id
        and cm.contract_role = 'ADMIN_ULP'
        and cm.operational_unit_id = v_unit
    );
  end if;
  return false;
end;
$$;

create function kehadiran_private.unit_display_name(p_unit_id uuid, p_month date)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select nh.name
      from public.organization_name_history nh
      where nh.organization_unit_id = p_unit_id
        and nh.effective_from <= (p_month + interval '1 month - 1 day')::date
        and (nh.effective_to is null or nh.effective_to > (p_month + interval '1 month - 1 day')::date)
      order by nh.effective_from desc
      limit 1
    ),
    (select ou.legacy_key from public.organization_units ou where ou.id = p_unit_id),
    ''
  );
$$;

create function kehadiran_private.group_roster(
  p_contract_id uuid,
  p_up3_id uuid,
  p_group_key text,
  p_month date
)
returns table (
  employee_id uuid,
  nip text,
  name text,
  position_name text,
  unit_name text,
  unit_legacy_key text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_unit uuid;
  v_month_end date := (p_month + interval '1 month - 1 day')::date;
begin
  if p_group_key like 'ulp:%' then
    v_unit := kehadiran_private.group_unit_id(p_group_key);
    if v_unit is null or not exists (
      select 1 from public.organization_units ou
      where ou.id = v_unit and ou.type = 'ULP' and ou.parent_id = p_up3_id
    ) then
      return;
    end if;
  end if;

  return query
  with unit_at_month as (
    select distinct on (euh.employee_id)
      euh.employee_id, euh.unit_id
    from public.employee_unit_history euh
    where euh.contract_id = p_contract_id
      and euh.up3_id = p_up3_id
      and euh.effective_from <= v_month_end
      and (euh.effective_to is null or euh.effective_to > v_month_end)
    order by euh.employee_id, euh.effective_from desc
  ),
  status_at_month as (
    select distinct on (esh.employee_id)
      esh.employee_id, esh.status
    from public.employee_status_history esh
    where esh.effective_from <= v_month_end
      and (esh.effective_to is null or esh.effective_to > v_month_end)
    order by esh.employee_id, esh.effective_from desc
  ),
  position_at_month as (
    select distinct on (eph.employee_id)
      eph.employee_id, p.name as position_name
    from public.employee_position_history eph
    left join public.positions p on p.id = eph.position_id
    where eph.effective_from <= v_month_end
      and (eph.effective_to is null or eph.effective_to > v_month_end)
    order by eph.employee_id, eph.effective_from desc
  ),
  unit_info as (
    select
      ou.id,
      ou.legacy_key,
      kehadiran_private.unit_display_name(ou.id, p_month) as display_name
    from public.organization_units ou
    where ou.id = p_up3_id or ou.parent_id = p_up3_id
  )
  select
    e.id,
    e.nip,
    e.name,
    coalesce(pos.position_name, ''),
    coalesce(ui.display_name, ''),
    coalesce(ui.legacy_key, '')
  from public.employees e
  join unit_at_month uam on uam.employee_id = e.id
  left join status_at_month sam on sam.employee_id = e.id
  left join position_at_month pos on pos.employee_id = e.id
  left join unit_info ui on ui.id = uam.unit_id
  where coalesce(sam.status, 'Aktif') = 'Aktif'
    and (
      (p_group_key = 'up3-admin' and uam.unit_id = p_up3_id and coalesce(pos.position_name, '') not ilike '%operator%bs%')
      or (p_group_key = 'up3-bs' and uam.unit_id = p_up3_id and coalesce(pos.position_name, '') ilike '%operator%bs%')
      or (v_unit is not null and uam.unit_id = v_unit)
    )
  order by ui.legacy_key nulls last, e.name, e.nip;
end;
$$;

-- ---------- RPC baca utama ----------

create function public.kehadiran_get_month(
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
  v_month_end date;
  v_up3_name text;
  v_up3_legacy text;
  v_std_days integer;
  v_groups jsonb := '[]'::jsonb;
  v_group record;
  v_group_type text;
  v_unit_id uuid;
  v_unit_name text;
  v_unit_legacy text;
  v_unit_code text;
  v_group_title text;
  v_schedule_title text;
  v_short_title text;
  v_employees jsonb;
  v_sched public.kehadiran_schedule_sheets%rowtype;
  v_att public.kehadiran_attendance_sheets%rowtype;
  v_sched_cells jsonb;
  v_att_primary jsonb;
  v_att_replacements jsonb;
  v_group_json jsonb;
begin
  if p_month is null or extract(day from p_month) <> 1 then
    raise exception 'Periode bulan tidak valid';
  end if;
  if not exists (select 1 from public.contracts c where c.id = p_contract_id and c.status = 'active') then
    raise exception 'Kontrak tidak ditemukan';
  end if;

  v_month_end := (p_month + interval '1 month - 1 day')::date;
  select ou.legacy_key, kehadiran_private.unit_display_name(ou.id, p_month)
    into v_up3_legacy, v_up3_name
  from public.organization_units ou
  where ou.id = p_up3_id and ou.type = 'UP3';
  if v_up3_name is null then
    raise exception 'UP3 tidak ditemukan';
  end if;

  select coalesce(
    (select ps.std_days from public.kehadiran_period_settings ps
     where ps.contract_id = p_contract_id and ps.up3_id = p_up3_id and ps.period_month = p_month),
    22
  ) into v_std_days;

  for v_group in
    select * from (
      select 1 as sort_order, 'up3-admin'::text as group_key, 'UP3_ADMIN'::text as group_type, null::uuid as unit_id
      union all
      select 2, 'up3-bs', 'UP3_OPERATOR_BS', null::uuid
      union all
      select 100 + coalesce(ou.sort_order, 0), 'ulp:' || ou.id::text, 'ULP', ou.id
      from public.organization_units ou
      where ou.parent_id = p_up3_id and ou.type = 'ULP' and ou.own_status = 'Aktif'
    ) g
    order by g.sort_order, g.group_key
  loop
    if not kehadiran_private.can_read_group(p_contract_id, p_up3_id, v_group.group_key) then
      continue;
    end if;

    v_unit_id := v_group.unit_id;
    v_unit_legacy := null;
    if v_group.group_key = 'up3-admin' then
      v_group_title := 'ABSENSI PIKET KOORDINATOR DAN ADMINISTRASI ' || upper(v_up3_name);
      v_schedule_title := 'JADWAL PIKET KOORDINATOR DAN ADMINISTRASI ' || upper(v_up3_name);
      v_short_title := 'Koordinator & Admin UP3';
      v_unit_name := v_up3_name;
      v_unit_legacy := v_up3_legacy;
      v_unit_code := 'UP3_' || upper(regexp_replace(v_up3_name, '^UP3[[:space:]]+', '', 'i'));
    elsif v_group.group_key = 'up3-bs' then
      v_group_title := 'ABSENSI PIKET OPERATOR BASE STATION ' || upper(v_up3_name);
      v_schedule_title := 'JADWAL PIKET OPERATOR BASE STATION ' || upper(v_up3_name);
      v_short_title := 'Operator Base Station';
      v_unit_name := v_up3_name;
      v_unit_legacy := v_up3_legacy;
      v_unit_code := 'UP3_' || upper(regexp_replace(v_up3_name, '^UP3[[:space:]]+', '', 'i'));
    else
      v_unit_id := kehadiran_private.group_unit_id(v_group.group_key);
      v_unit_name := kehadiran_private.unit_display_name(v_unit_id, p_month);
      select ou.legacy_key into v_unit_legacy from public.organization_units ou where ou.id = v_unit_id;
      v_group_title := 'ABSENSI PIKET ' || upper(v_unit_name);
      v_schedule_title := 'JADWAL PIKET ' || upper(v_unit_name);
      v_short_title := v_unit_name;
      v_unit_code := upper(regexp_replace(v_unit_name, '^ULP[[:space:]]+', '', 'i'));
    end if;
    v_unit_code := trim(both '_' from regexp_replace(v_unit_code, '[^A-Za-z0-9]+', '_', 'g'));

    select coalesce(jsonb_agg(jsonb_build_object(
      'employee_id', r.employee_id,
      'name', r.name,
      'nip', r.nip,
      'position_name', r.position_name,
      'unit_name', r.unit_name,
      'unit_legacy_key', r.unit_legacy_key,
      'shift_hours', coalesce(es.shift_hours, 8)
    ) order by r.name, r.nip), '[]'::jsonb)
    into v_employees
    from kehadiran_private.group_roster(p_contract_id, p_up3_id, v_group.group_key, p_month) r
    left join public.kehadiran_employee_settings es
      on es.contract_id = p_contract_id and es.up3_id = p_up3_id and es.employee_id = r.employee_id;

    select * into v_sched
    from public.kehadiran_schedule_sheets s
    where s.contract_id = p_contract_id and s.up3_id = p_up3_id
      and s.group_key = v_group.group_key and s.period_month = p_month;
    if not found then v_sched := null; end if;

    select * into v_att
    from public.kehadiran_attendance_sheets a
    where a.contract_id = p_contract_id and a.up3_id = p_up3_id
      and a.group_key = v_group.group_key and a.period_month = p_month;
    if not found then v_att := null; end if;

    v_sched_cells := '{}'::jsonb;
    if v_sched.id is not null then
      select coalesce(jsonb_object_agg(t.employee_id::text, t.days), '{}'::jsonb)
        into v_sched_cells
      from (
        select c.employee_id, jsonb_object_agg(c.day::text, c.code) as days
        from public.kehadiran_schedule_cells c
        where c.sheet_id = v_sched.id
        group by c.employee_id
      ) t;
    end if;

    v_att_primary := '{}'::jsonb;
    v_att_replacements := '{}'::jsonb;
    if v_att.id is not null then
      select coalesce(jsonb_object_agg(t.employee_id::text, t.days), '{}'::jsonb)
        into v_att_primary
      from (
        select c.employee_id, jsonb_object_agg(c.day::text, c.code) as days
        from public.kehadiran_attendance_cells c
        where c.attendance_sheet_id = v_att.id and c.kind = 'PRIMARY'
        group by c.employee_id
      ) t;
      select coalesce(jsonb_object_agg(t.employee_id::text, t.days), '{}'::jsonb)
        into v_att_replacements
      from (
        select c.employee_id, jsonb_object_agg(c.day::text, c.code) as days
        from public.kehadiran_attendance_cells c
        where c.attendance_sheet_id = v_att.id and c.kind = 'REPLACEMENT'
        group by c.employee_id
      ) t;
    end if;

    v_group_json := jsonb_build_object(
      'group_key', v_group.group_key,
      'group_type', v_group.group_type,
      'title', v_group_title,
      'schedule_title', v_schedule_title,
      'short_title', v_short_title,
      'unit_id', v_unit_id,
      'unit_legacy_key', case when v_unit_legacy is null then null else v_unit_legacy end,
      'unit_name', v_unit_name,
      'unit_code', v_unit_code,
      'unit_code2', 'UNIT_' || v_unit_code,
      'can_manage', kehadiran_private.can_manage_group(p_contract_id, p_up3_id, v_group.group_key),
      'employees', v_employees,
      'schedule', jsonb_build_object(
        'exists', v_sched.id is not null,
        'status', coalesce(v_sched.status, 'DRAFT'),
        'revision', coalesce(v_sched.revision, 0),
        'published_at', v_sched.published_at,
        'cells', v_sched_cells
      ),
      'attendance', jsonb_build_object(
        'exists', v_att.id is not null,
        'status', coalesce(v_att.status, 'DRAFT'),
        'revision', coalesce(v_att.revision, 0),
        'finalized_at', v_att.finalized_at,
        'needs_review', coalesce(v_att.needs_review, false),
        'primary', v_att_primary,
        'replacements', v_att_replacements
      )
    );
    v_groups := v_groups || jsonb_build_array(v_group_json);
  end loop;

  return jsonb_build_object(
    'month', p_month,
    'std_days', v_std_days,
    'can_edit_std_days', public.auth_is_super_admin() or kehadiran_private.is_admin_up3(p_contract_id, p_up3_id),
    'groups', v_groups
  );
end;
$$;

-- ---------- RPC simpan sel ----------

create function public.kehadiran_save_cell(
  p_contract_id uuid,
  p_up3_id uuid,
  p_month date,
  p_group_key text,
  p_employee_id uuid,
  p_sheet_kind text,
  p_day integer,
  p_code text,
  p_expected_revision integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text := nullif(trim(coalesce(p_code, '')), '');
  v_month_days integer;
  v_unit_id uuid;
  v_sched public.kehadiran_schedule_sheets%rowtype;
  v_att public.kehadiran_attendance_sheets%rowtype;
  v_sched_code text;
  v_old_code text;
  v_new_code text;
  v_changed boolean := false;
  v_review boolean := false;
  v_rev integer;
  v_status text;
begin
  if auth.uid() is null then
    raise exception 'Sesi tidak valid' using errcode = '42501';
  end if;
  if p_month is null or extract(day from p_month) <> 1 then
    raise exception 'Periode bulan tidak valid';
  end if;
  if not kehadiran_private.can_manage_group(p_contract_id, p_up3_id, p_group_key) then
    raise exception 'Anda tidak memiliki izin mengelola kehadiran kelompok ini' using errcode = '42501';
  end if;
  v_month_days := extract(day from (p_month + interval '1 month - 1 day'))::integer;
  if p_day is null or p_day < 1 or p_day > v_month_days then
    raise exception 'Tanggal tidak valid';
  end if;
  if not exists (
    select 1 from kehadiran_private.group_roster(p_contract_id, p_up3_id, p_group_key, p_month) r
    where r.employee_id = p_employee_id
  ) then
    raise exception 'Pegawai tidak termasuk kelompok pada periode ini';
  end if;
  v_unit_id := kehadiran_private.group_unit_id(p_group_key);

  if p_sheet_kind = 'schedule' then
    if v_code is not null and v_code not in ('P', 'S', 'M', 'SP', 'L') then
      raise exception 'Kode jadwal tidak valid';
    end if;
    select * into v_att
    from public.kehadiran_attendance_sheets a
    where a.contract_id = p_contract_id and a.up3_id = p_up3_id
      and a.group_key = p_group_key and a.period_month = p_month
    for update;
    if v_att.id is not null and v_att.status = 'FINAL' then
      raise exception 'Absensi sudah final. Buka kembali absensi sebelum mengubah jadwal.';
    end if;
    select * into v_sched
    from public.kehadiran_schedule_sheets s
    where s.contract_id = p_contract_id and s.up3_id = p_up3_id
      and s.group_key = p_group_key and s.period_month = p_month
    for update;
    if v_sched.id is null then
      if coalesce(p_expected_revision, 0) <> 0 then
        raise exception 'Jadwal berubah di sesi lain. Muat ulang data terbaru.' using errcode = '40001';
      end if;
      if v_code is null then
        return jsonb_build_object('revision', 0, 'status', 'DRAFT', 'changed', false, 'needs_review', false);
      end if;
      insert into public.kehadiran_schedule_sheets
        (contract_id, up3_id, group_key, unit_id, period_month, status, revision, created_by, updated_by)
      values
        (p_contract_id, p_up3_id, p_group_key, v_unit_id, p_month, 'DRAFT', 0, auth.uid(), auth.uid())
      returning * into v_sched;
    elsif p_expected_revision is distinct from v_sched.revision then
      raise exception 'Jadwal berubah di sesi lain. Muat ulang data terbaru.' using errcode = '40001';
    end if;

    select c.code into v_old_code
    from public.kehadiran_schedule_cells c
    where c.sheet_id = v_sched.id and c.employee_id = p_employee_id and c.day = p_day;

    if v_code is null then
      delete from public.kehadiran_schedule_cells
      where sheet_id = v_sched.id and employee_id = p_employee_id and day = p_day;
    else
      insert into public.kehadiran_schedule_cells (sheet_id, employee_id, day, code)
      values (v_sched.id, p_employee_id, p_day, v_code)
      on conflict (sheet_id, employee_id, day) do update set code = excluded.code;
    end if;
    v_changed := v_code is distinct from v_old_code;
    v_rev := v_sched.revision;
    v_status := v_sched.status;
    if v_changed then
      update public.kehadiran_schedule_sheets
      set revision = revision + 1, updated_by = auth.uid(), updated_at = now()
      where id = v_sched.id
      returning revision, status into v_rev, v_status;
      if v_status = 'PUBLISHED' then
        update public.kehadiran_attendance_sheets
        set needs_review = true, updated_at = now(), updated_by = auth.uid()
        where contract_id = p_contract_id and up3_id = p_up3_id
          and group_key = p_group_key and period_month = p_month
          and status = 'DRAFT';
        v_review := found;
      end if;
    end if;
    return jsonb_build_object(
      'sheet_kind', 'schedule',
      'revision', v_rev,
      'status', v_status,
      'changed', v_changed,
      'needs_review', v_review,
      'code', coalesce(v_code, '')
    );

  elsif p_sheet_kind in ('attendance_primary', 'attendance_replacement') then
    if p_sheet_kind = 'attendance_primary' then
      if v_code is not null and v_code not in ('P', 'S', 'M', 'SP', 'L', 'Sakit', 'Cuti', 'Izin', 'PGC', 'PGI', 'PGS') then
        raise exception 'Kode absensi tidak valid';
      end if;
    else
      if v_code is not null and v_code not in ('PGC', 'PGI', 'PGS') then
        raise exception 'Kode pengganti tidak valid';
      end if;
    end if;

    select * into v_sched
    from public.kehadiran_schedule_sheets s
    where s.contract_id = p_contract_id and s.up3_id = p_up3_id
      and s.group_key = p_group_key and s.period_month = p_month
      and s.status = 'PUBLISHED';
    if v_sched.id is null then
      raise exception 'Terbitkan jadwal terlebih dahulu sebelum mengisi absensi.';
    end if;
    select coalesce(c.code, '') into v_sched_code
    from public.kehadiran_schedule_cells c
    where c.sheet_id = v_sched.id and c.employee_id = p_employee_id and c.day = p_day;

    select * into v_att
    from public.kehadiran_attendance_sheets a
    where a.contract_id = p_contract_id and a.up3_id = p_up3_id
      and a.group_key = p_group_key and a.period_month = p_month
    for update;
    if v_att.id is not null then
      if p_expected_revision is distinct from v_att.revision then
        raise exception 'Absensi berubah di sesi lain. Muat ulang data terbaru.' using errcode = '40001';
      end if;
      if v_att.status = 'FINAL' then
        raise exception 'Absensi sudah final. Buka kembali absensi untuk melakukan koreksi.';
      end if;
    end if;

    if p_sheet_kind = 'attendance_primary' then
      v_new_code := case when v_code is null or v_code = v_sched_code then null else v_code end;
    else
      v_new_code := v_code;
    end if;

    if v_att.id is null and v_new_code is null then
      return jsonb_build_object(
        'sheet_kind', p_sheet_kind, 'revision', 0, 'status', 'DRAFT', 'changed', false,
        'needs_review', false, 'effective_code', v_sched_code, 'override_code', ''
      );
    end if;
    if v_att.id is null then
      if coalesce(p_expected_revision, 0) <> 0 then
        raise exception 'Absensi berubah di sesi lain. Muat ulang data terbaru.' using errcode = '40001';
      end if;
      insert into public.kehadiran_attendance_sheets
        (contract_id, up3_id, group_key, unit_id, period_month, status, revision, created_by, updated_by)
      values
        (p_contract_id, p_up3_id, p_group_key, v_unit_id, p_month, 'DRAFT', 0, auth.uid(), auth.uid())
      returning * into v_att;
    end if;

    if p_sheet_kind = 'attendance_primary' then
      select c.code into v_old_code
      from public.kehadiran_attendance_cells c
      where c.attendance_sheet_id = v_att.id and c.employee_id = p_employee_id
        and c.day = p_day and c.kind = 'PRIMARY';
    else
      select c.code into v_old_code
      from public.kehadiran_attendance_cells c
      where c.attendance_sheet_id = v_att.id and c.employee_id = p_employee_id
        and c.day = p_day and c.kind = 'REPLACEMENT';
    end if;

    if v_new_code is null then
      delete from public.kehadiran_attendance_cells c
      where c.attendance_sheet_id = v_att.id and c.employee_id = p_employee_id
        and c.day = p_day
        and c.kind = case when p_sheet_kind = 'attendance_primary' then 'PRIMARY' else 'REPLACEMENT' end;
    else
      insert into public.kehadiran_attendance_cells (attendance_sheet_id, employee_id, day, kind, code)
      values (
        v_att.id, p_employee_id, p_day,
        case when p_sheet_kind = 'attendance_primary' then 'PRIMARY' else 'REPLACEMENT' end,
        v_new_code
      )
      on conflict (attendance_sheet_id, employee_id, day, kind) do update set code = excluded.code;
    end if;

    v_changed := v_new_code is distinct from v_old_code;
    v_rev := v_att.revision;
    v_status := v_att.status;
    if v_changed then
      update public.kehadiran_attendance_sheets
      set revision = revision + 1, updated_by = auth.uid(), updated_at = now()
      where id = v_att.id
      returning revision, status into v_rev, v_status;
    end if;
    return jsonb_build_object(
      'sheet_kind', p_sheet_kind,
      'revision', v_rev,
      'status', v_status,
      'changed', v_changed,
      'needs_review', v_att.needs_review,
      'effective_code', case when p_sheet_kind = 'attendance_primary' then coalesce(v_new_code, v_sched_code) else '' end,
      'override_code', coalesce(v_new_code, '')
    );
  else
    raise exception 'Jenis lembar tidak valid';
  end if;
end;
$$;

-- ---------- RPC publikasi, finalisasi, koreksi ----------

create function public.kehadiran_publish_schedule(
  p_contract_id uuid,
  p_up3_id uuid,
  p_month date,
  p_group_key text,
  p_expected_revision integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sched public.kehadiran_schedule_sheets%rowtype;
  v_att public.kehadiran_attendance_sheets%rowtype;
  v_review boolean := false;
begin
  if auth.uid() is null then
    raise exception 'Sesi tidak valid' using errcode = '42501';
  end if;
  if not kehadiran_private.can_manage_group(p_contract_id, p_up3_id, p_group_key) then
    raise exception 'Anda tidak memiliki izin menerbitkan jadwal kelompok ini' using errcode = '42501';
  end if;
  select * into v_sched
  from public.kehadiran_schedule_sheets s
  where s.contract_id = p_contract_id and s.up3_id = p_up3_id
    and s.group_key = p_group_key and s.period_month = p_month
  for update;
  if v_sched.id is null then
    raise exception 'Jadwal belum diisi';
  end if;
  if p_expected_revision is distinct from v_sched.revision then
    raise exception 'Jadwal berubah di sesi lain. Muat ulang data terbaru.' using errcode = '40001';
  end if;
  if not exists (select 1 from public.kehadiran_schedule_cells c where c.sheet_id = v_sched.id) then
    raise exception 'Jadwal masih kosong';
  end if;
  select * into v_att
  from public.kehadiran_attendance_sheets a
  where a.contract_id = p_contract_id and a.up3_id = p_up3_id
    and a.group_key = p_group_key and a.period_month = p_month
  for update;
  if v_att.id is not null and v_att.status = 'FINAL' then
    raise exception 'Absensi sudah final. Buka kembali absensi sebelum mengubah jadwal.';
  end if;
  if v_sched.status <> 'PUBLISHED' then
    update public.kehadiran_schedule_sheets
    set status = 'PUBLISHED', revision = revision + 1,
        published_at = now(), published_by = auth.uid(),
        updated_at = now(), updated_by = auth.uid()
    where id = v_sched.id
    returning * into v_sched;
    if v_att.id is not null then
      update public.kehadiran_attendance_sheets
      set needs_review = true, updated_at = now(), updated_by = auth.uid()
      where id = v_att.id;
      v_review := true;
    end if;
  end if;
  return jsonb_build_object(
    'status', v_sched.status, 'revision', v_sched.revision,
    'published_at', v_sched.published_at, 'needs_review', v_review
  );
end;
$$;

create function public.kehadiran_finalize_attendance(
  p_contract_id uuid,
  p_up3_id uuid,
  p_month date,
  p_group_key text,
  p_expected_revision integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_unit_id uuid;
  v_sched public.kehadiran_schedule_sheets%rowtype;
  v_att public.kehadiran_attendance_sheets%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Sesi tidak valid' using errcode = '42501';
  end if;
  if not kehadiran_private.can_manage_group(p_contract_id, p_up3_id, p_group_key) then
    raise exception 'Anda tidak memiliki izin memfinalkan absensi kelompok ini' using errcode = '42501';
  end if;
  if p_month is null or extract(day from p_month) <> 1 then
    raise exception 'Periode bulan tidak valid';
  end if;
  select * into v_sched
  from public.kehadiran_schedule_sheets s
  where s.contract_id = p_contract_id and s.up3_id = p_up3_id
    and s.group_key = p_group_key and s.period_month = p_month
    and s.status = 'PUBLISHED';
  if v_sched.id is null then
    raise exception 'Terbitkan jadwal terlebih dahulu sebelum memfinalkan absensi.';
  end if;
  select * into v_att
  from public.kehadiran_attendance_sheets a
  where a.contract_id = p_contract_id and a.up3_id = p_up3_id
    and a.group_key = p_group_key and a.period_month = p_month
  for update;
  if v_att.id is null then
    if coalesce(p_expected_revision, 0) <> 0 then
      raise exception 'Absensi berubah di sesi lain. Muat ulang data terbaru.' using errcode = '40001';
    end if;
    v_unit_id := kehadiran_private.group_unit_id(p_group_key);
    insert into public.kehadiran_attendance_sheets
      (contract_id, up3_id, group_key, unit_id, period_month, status, revision, needs_review, finalized_at, finalized_by, created_by, updated_by)
    values
      (p_contract_id, p_up3_id, p_group_key, v_unit_id, p_month, 'FINAL', 1, false, now(), auth.uid(), auth.uid(), auth.uid())
    returning * into v_att;
  else
    if p_expected_revision is distinct from v_att.revision then
      raise exception 'Absensi berubah di sesi lain. Muat ulang data terbaru.' using errcode = '40001';
    end if;
    if v_att.status = 'FINAL' then
      return jsonb_build_object('status', 'FINAL', 'revision', v_att.revision, 'finalized_at', v_att.finalized_at, 'needs_review', false);
    end if;
    update public.kehadiran_attendance_sheets
    set status = 'FINAL', needs_review = false, finalized_at = now(), finalized_by = auth.uid(),
        revision = revision + 1, updated_at = now(), updated_by = auth.uid()
    where id = v_att.id
    returning * into v_att;
  end if;
  insert into public.kehadiran_attendance_history (attendance_sheet_id, actor_id, action, details)
  values (v_att.id, auth.uid(), 'FINALIZE', jsonb_build_object('revision', v_att.revision));
  return jsonb_build_object('status', 'FINAL', 'revision', v_att.revision, 'finalized_at', v_att.finalized_at, 'needs_review', false);
end;
$$;

create function public.kehadiran_reopen_attendance(
  p_contract_id uuid,
  p_up3_id uuid,
  p_month date,
  p_group_key text,
  p_reason text,
  p_expected_revision integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := trim(coalesce(p_reason, ''));
  v_att public.kehadiran_attendance_sheets%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Sesi tidak valid' using errcode = '42501';
  end if;
  if not kehadiran_private.can_manage_group(p_contract_id, p_up3_id, p_group_key) then
    raise exception 'Anda tidak memiliki izin membuka kembali absensi kelompok ini' using errcode = '42501';
  end if;
  if length(v_reason) < 3 then
    raise exception 'Alasan koreksi wajib diisi minimal 3 karakter';
  end if;
  select * into v_att
  from public.kehadiran_attendance_sheets a
  where a.contract_id = p_contract_id and a.up3_id = p_up3_id
    and a.group_key = p_group_key and a.period_month = p_month
  for update;
  if v_att.id is null then
    raise exception 'Absensi belum tersedia';
  end if;
  if p_expected_revision is distinct from v_att.revision then
    raise exception 'Absensi berubah di sesi lain. Muat ulang data terbaru.' using errcode = '40001';
  end if;
  if v_att.status <> 'FINAL' then
    raise exception 'Absensi belum final';
  end if;
  update public.kehadiran_attendance_sheets
  set status = 'DRAFT', finalized_at = null, finalized_by = null,
      reopen_reason = v_reason, revision = revision + 1,
      updated_at = now(), updated_by = auth.uid()
  where id = v_att.id
  returning * into v_att;
  insert into public.kehadiran_attendance_history (attendance_sheet_id, actor_id, action, reason, details)
  values (v_att.id, auth.uid(), 'REOPEN', v_reason, jsonb_build_object('revision', v_att.revision));
  return jsonb_build_object('status', 'DRAFT', 'revision', v_att.revision, 'needs_review', v_att.needs_review);
end;
$$;

create function public.kehadiran_clear_review(
  p_contract_id uuid,
  p_up3_id uuid,
  p_month date,
  p_group_key text,
  p_expected_revision integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_att public.kehadiran_attendance_sheets%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Sesi tidak valid' using errcode = '42501';
  end if;
  if not kehadiran_private.can_manage_group(p_contract_id, p_up3_id, p_group_key) then
    raise exception 'Anda tidak memiliki izin mengelola absensi kelompok ini' using errcode = '42501';
  end if;
  select * into v_att
  from public.kehadiran_attendance_sheets a
  where a.contract_id = p_contract_id and a.up3_id = p_up3_id
    and a.group_key = p_group_key and a.period_month = p_month
  for update;
  if v_att.id is null then
    raise exception 'Absensi belum tersedia';
  end if;
  if p_expected_revision is distinct from v_att.revision then
    raise exception 'Absensi berubah di sesi lain. Muat ulang data terbaru.' using errcode = '40001';
  end if;
  update public.kehadiran_attendance_sheets
  set needs_review = false, revision = revision + 1, updated_at = now(), updated_by = auth.uid()
  where id = v_att.id
  returning * into v_att;
  insert into public.kehadiran_attendance_history (attendance_sheet_id, actor_id, action, details)
  values (v_att.id, auth.uid(), 'REVIEW_CLEARED', jsonb_build_object('revision', v_att.revision));
  return jsonb_build_object('status', v_att.status, 'revision', v_att.revision, 'needs_review', false);
end;
$$;

-- ---------- RPC pengaturan KHK ----------

create function public.kehadiran_set_std_days(
  p_contract_id uuid,
  p_up3_id uuid,
  p_month date,
  p_std_days integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Sesi tidak valid' using errcode = '42501';
  end if;
  if not (public.auth_is_super_admin() or kehadiran_private.is_admin_up3(p_contract_id, p_up3_id)) then
    raise exception 'Hanya Admin UP3 atau Super Admin yang dapat mengatur hari kerja standar' using errcode = '42501';
  end if;
  if p_month is null or extract(day from p_month) <> 1 then
    raise exception 'Periode bulan tidak valid';
  end if;
  if p_std_days is null or p_std_days < 1 or p_std_days > 31 then
    raise exception 'Hari kerja standar harus 1 sampai 31';
  end if;
  insert into public.kehadiran_period_settings (contract_id, up3_id, period_month, std_days, updated_by, updated_at)
  values (p_contract_id, p_up3_id, p_month, p_std_days, auth.uid(), now())
  on conflict (contract_id, up3_id, period_month) do update
  set std_days = excluded.std_days, updated_by = auth.uid(), updated_at = now();
  return jsonb_build_object('std_days', p_std_days);
end;
$$;

create function public.kehadiran_set_shift_hours(
  p_contract_id uuid,
  p_up3_id uuid,
  p_month date,
  p_group_key text,
  p_employee_id uuid,
  p_shift_hours integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Sesi tidak valid' using errcode = '42501';
  end if;
  if not kehadiran_private.can_manage_group(p_contract_id, p_up3_id, p_group_key) then
    raise exception 'Anda tidak memiliki izin mengatur jam shift kelompok ini' using errcode = '42501';
  end if;
  if p_shift_hours is null or p_shift_hours < 1 or p_shift_hours > 24 then
    raise exception 'Jam shift harus 1 sampai 24';
  end if;
  if not exists (
    select 1 from kehadiran_private.group_roster(p_contract_id, p_up3_id, p_group_key, p_month) r
    where r.employee_id = p_employee_id
  ) then
    raise exception 'Pegawai tidak termasuk kelompok pada periode ini';
  end if;
  insert into public.kehadiran_employee_settings (contract_id, up3_id, employee_id, shift_hours, updated_by, updated_at)
  values (p_contract_id, p_up3_id, p_employee_id, p_shift_hours, auth.uid(), now())
  on conflict (contract_id, up3_id, employee_id) do update
  set shift_hours = excluded.shift_hours, updated_by = auth.uid(), updated_at = now();
  return jsonb_build_object('shift_hours', p_shift_hours);
end;
$$;

-- ---------- Hak eksekusi ----------

revoke all on function kehadiran_private.group_unit_id(text) from public, anon, authenticated;
revoke all on function kehadiran_private.is_admin_up3(uuid, uuid) from public, anon, authenticated;
revoke all on function kehadiran_private.can_read_group(uuid, uuid, text) from public, anon, authenticated;
revoke all on function kehadiran_private.can_manage_group(uuid, uuid, text) from public, anon, authenticated;
revoke all on function kehadiran_private.unit_display_name(uuid, date) from public, anon, authenticated;
revoke all on function kehadiran_private.group_roster(uuid, uuid, text, date) from public, anon, authenticated;

revoke all on function public.kehadiran_get_month(uuid, uuid, date) from public, anon;
revoke all on function public.kehadiran_save_cell(uuid, uuid, date, text, uuid, text, integer, text, integer) from public, anon;
revoke all on function public.kehadiran_publish_schedule(uuid, uuid, date, text, integer) from public, anon;
revoke all on function public.kehadiran_finalize_attendance(uuid, uuid, date, text, integer) from public, anon;
revoke all on function public.kehadiran_reopen_attendance(uuid, uuid, date, text, text, integer) from public, anon;
revoke all on function public.kehadiran_clear_review(uuid, uuid, date, text, integer) from public, anon;
revoke all on function public.kehadiran_set_std_days(uuid, uuid, date, integer) from public, anon;
revoke all on function public.kehadiran_set_shift_hours(uuid, uuid, date, text, uuid, integer) from public, anon;

grant execute on function public.kehadiran_get_month(uuid, uuid, date) to authenticated;
grant execute on function public.kehadiran_save_cell(uuid, uuid, date, text, uuid, text, integer, text, integer) to authenticated;
grant execute on function public.kehadiran_publish_schedule(uuid, uuid, date, text, integer) to authenticated;
grant execute on function public.kehadiran_finalize_attendance(uuid, uuid, date, text, integer) to authenticated;
grant execute on function public.kehadiran_reopen_attendance(uuid, uuid, date, text, text, integer) to authenticated;
grant execute on function public.kehadiran_clear_review(uuid, uuid, date, text, integer) to authenticated;
grant execute on function public.kehadiran_set_std_days(uuid, uuid, date, integer) to authenticated;
grant execute on function public.kehadiran_set_shift_hours(uuid, uuid, date, text, uuid, integer) to authenticated;

notify pgrst, 'reload schema';
