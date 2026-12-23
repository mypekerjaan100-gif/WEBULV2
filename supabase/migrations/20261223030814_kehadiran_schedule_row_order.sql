create table public.kehadiran_schedule_row_orders (
  contract_id uuid not null references public.contracts(id) on delete cascade,
  up3_id uuid not null references public.organization_units(id),
  group_key text not null,
  period_month date not null check (extract(day from period_month) = 1),
  employee_ids uuid[] not null check (
    cardinality(employee_ids) > 0
    and array_position(employee_ids, null) is null
  ),
  revision integer not null default 1 check (revision >= 1),
  created_by uuid references auth.users(id),
  updated_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (contract_id, up3_id, group_key, period_month),
  constraint kehadiran_schedule_row_order_group_key_shape check (
    group_key in ('up3-admin', 'up3-bs')
    or group_key ~ '^ulp:[0-9a-f-]{36}$'
  )
);

alter table public.kehadiran_schedule_row_orders enable row level security;
revoke all on table public.kehadiran_schedule_row_orders
  from public, anon, authenticated;

create function public.kehadiran_set_schedule_row_order(
  p_contract_id uuid,
  p_up3_id uuid,
  p_month date,
  p_group_key text,
  p_employee_ids uuid[],
  p_expected_revision integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.kehadiran_schedule_row_orders%rowtype;
  v_roster_count integer;
  v_distinct_count integer;
  v_changed boolean := false;
begin
  if auth.uid() is null then
    raise exception 'Sesi tidak valid' using errcode = '42501';
  end if;
  if p_month is null or extract(day from p_month) <> 1 then
    raise exception 'Periode bulan tidak valid';
  end if;
  if not kehadiran_private.can_manage_group(
    p_contract_id,
    p_up3_id,
    p_group_key
  ) then
    raise exception 'Anda tidak memiliki izin mengelola urutan Jadwal kelompok ini'
      using errcode = '42501';
  end if;
  if p_employee_ids is null or cardinality(p_employee_ids) = 0
     or array_position(p_employee_ids, null) is not null then
    raise exception 'Urutan pegawai tidak valid';
  end if;

  select count(*)
  into v_roster_count
  from kehadiran_private.group_roster(
    p_contract_id,
    p_up3_id,
    p_group_key,
    p_month
  );

  select count(distinct employee_id)
  into v_distinct_count
  from unnest(p_employee_ids) employee_id;

  if cardinality(p_employee_ids) <> v_roster_count
     or v_distinct_count <> v_roster_count
     or exists (
       select 1
       from unnest(p_employee_ids) submitted(employee_id)
       where not exists (
         select 1
         from kehadiran_private.group_roster(
           p_contract_id,
           p_up3_id,
           p_group_key,
           p_month
         ) roster
         where roster.employee_id = submitted.employee_id
       )
     ) then
    raise exception 'Daftar pegawai berubah. Muat ulang Kehadiran lalu atur kembali urutannya.'
      using errcode = '40001';
  end if;

  select row_order.*
  into v_order
  from public.kehadiran_schedule_row_orders row_order
  where row_order.contract_id = p_contract_id
    and row_order.up3_id = p_up3_id
    and row_order.group_key = p_group_key
    and row_order.period_month = p_month
  for update;

  if v_order.contract_id is null then
    if coalesce(p_expected_revision, 0) <> 0 then
      raise exception 'Urutan Jadwal berubah di sesi lain. Muat ulang data terbaru.'
        using errcode = '40001';
    end if;
    insert into public.kehadiran_schedule_row_orders (
      contract_id,
      up3_id,
      group_key,
      period_month,
      employee_ids,
      revision,
      created_by,
      updated_by
    )
    values (
      p_contract_id,
      p_up3_id,
      p_group_key,
      p_month,
      p_employee_ids,
      1,
      auth.uid(),
      auth.uid()
    )
    returning * into v_order;
    v_changed := true;
  else
    if p_expected_revision is distinct from v_order.revision then
      raise exception 'Urutan Jadwal berubah di sesi lain. Muat ulang data terbaru.'
        using errcode = '40001';
    end if;
    if v_order.employee_ids is distinct from p_employee_ids then
      update public.kehadiran_schedule_row_orders
      set employee_ids = p_employee_ids,
          revision = revision + 1,
          updated_by = auth.uid(),
          updated_at = now()
      where contract_id = p_contract_id
        and up3_id = p_up3_id
        and group_key = p_group_key
        and period_month = p_month
      returning * into v_order;
      v_changed := true;
    end if;
  end if;

  return jsonb_build_object(
    'revision', v_order.revision,
    'employee_ids', to_jsonb(v_order.employee_ids),
    'changed', v_changed
  );
end;
$$;

revoke all on function public.kehadiran_set_schedule_row_order(
  uuid,
  uuid,
  date,
  text,
  uuid[],
  integer
) from public, anon, authenticated;

grant execute on function public.kehadiran_set_schedule_row_order(
  uuid,
  uuid,
  date,
  text,
  uuid[],
  integer
) to authenticated;

alter function public.kehadiran_get_month(uuid, uuid, date)
  rename to kehadiran_get_month_without_row_order;

revoke all on function public.kehadiran_get_month_without_row_order(
  uuid,
  uuid,
  date
) from public, anon, authenticated;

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
  v_payload jsonb;
begin
  v_payload := public.kehadiran_get_month_without_row_order(
    p_contract_id,
    p_up3_id,
    p_month
  );

  select jsonb_set(
    v_payload,
    '{groups}',
    coalesce(
      jsonb_agg(
        group_item.item || jsonb_build_object(
          'schedule_row_order',
          to_jsonb(coalesce(row_order.employee_ids, '{}'::uuid[])),
          'schedule_row_order_revision',
          coalesce(row_order.revision, 0)
        )
        order by group_item.ordinality
      ),
      '[]'::jsonb
    )
  )
  into v_payload
  from jsonb_array_elements(coalesce(v_payload->'groups', '[]'::jsonb))
    with ordinality as group_item(item, ordinality)
  left join public.kehadiran_schedule_row_orders row_order
    on row_order.contract_id = p_contract_id
   and row_order.up3_id = p_up3_id
   and row_order.group_key = group_item.item->>'group_key'
   and row_order.period_month = p_month;

  return v_payload;
end;
$$;

revoke all on function public.kehadiran_get_month(uuid, uuid, date)
  from public, anon, authenticated;
grant execute on function public.kehadiran_get_month(uuid, uuid, date)
  to authenticated;

comment on table public.kehadiran_schedule_row_orders
  is 'Custom employee row order used only by the monthly Kehadiran schedule view.';
comment on function public.kehadiran_set_schedule_row_order(
  uuid,
  uuid,
  date,
  text,
  uuid[],
  integer
) is 'Atomically validates and saves the complete employee order for one schedule group and month.';
