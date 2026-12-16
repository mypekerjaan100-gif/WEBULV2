-- Admin ULP dapat memakai koreksi tanggal/jam Lembur yang sama dengan
-- Super Admin, tetapi hanya untuk pengajuan berstatus SUBMITTED di ULP
-- penugasannya dan selama belum ada peserta yang disetujui.

do $$
declare
  v_def text;
  v_old_auth text := $old$  if not public.auth_is_super_admin() then
    raise exception 'Hanya Super Admin yang dapat mengoreksi Lembur' using errcode = '42501';
  end if;$old$;
  v_new_auth text := $new$  if not public.auth_is_super_admin() then
    if not exists (
      select 1
      from public.overtime_activities a
      join public.contract_memberships cm
        on cm.contract_id = a.contract_id
       and cm.operational_up3_id = a.up3_id
       and cm.operational_unit_id = a.unit_id
      where a.id = p_activity_id
        and a.deleted_at is null
        and cm.user_id = auth.uid()
        and cm.contract_role = 'ADMIN_ULP'
        and cm.status = 'ACTIVE'
        and cm.effective_from <= current_date
        and (cm.effective_to is null or current_date < cm.effective_to)
    ) then
      raise exception 'Hanya Super Admin atau Admin ULP pada ULP terkait yang dapat mengoreksi Lembur' using errcode = '42501';
    end if;
  end if;$new$;
  v_old_activity text := $old$  if not found or v_activity.deleted_at is not null then
    raise exception 'Pengajuan Lembur tidak tersedia';
  end if;$old$;
  v_new_activity text := $new$  if not found or v_activity.deleted_at is not null then
    raise exception 'Pengajuan Lembur tidak tersedia';
  end if;
  if not public.auth_is_super_admin() then
    if v_activity.status <> 'SUBMITTED' then
      raise exception 'Admin ULP hanya dapat mengoreksi lembur yang belum disetujui' using errcode = '42501';
    end if;
    if exists (
      select 1 from public.overtime_entries e
      where e.activity_id = p_activity_id
        and e.approval_status = 'APPROVED'
    ) then
      raise exception 'Koreksi dikunci karena sudah ada peserta yang disetujui' using errcode = '42501';
    end if;
  end if;$new$;
begin
  select pg_get_functiondef(p.oid)
  into v_def
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'correct_overtime_entry_super_admin_l7';
  if v_def is null then
    raise exception 'RPC koreksi Lembur terpadu tidak ditemukan';
  end if;
  if position(v_old_auth in v_def) = 0 then
    raise exception 'Pemeriksaan akses koreksi Lembur tidak ditemukan';
  end if;
  if position(v_old_activity in v_def) = 0 then
    raise exception 'Pemuatan pengajuan koreksi Lembur tidak ditemukan';
  end if;
  v_def := replace(v_def, v_old_auth, v_new_auth);
  v_def := replace(v_def, v_old_activity, v_new_activity);
  if position('Hanya Super Admin atau Admin ULP pada ULP terkait' in v_def) = 0
     or position('Admin ULP hanya dapat mengoreksi lembur yang belum disetujui' in v_def) = 0
     or position('Koreksi dikunci karena sudah ada peserta yang disetujui' in v_def) = 0 then
    raise exception 'Patch otorisasi koreksi Lembur gagal diterapkan';
  end if;
  execute v_def;
end;
$$;
