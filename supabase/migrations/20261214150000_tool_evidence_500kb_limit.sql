-- Bukti inspeksi alat dan serah terima dibatasi 500 KB per foto.
-- File lama tidak diubah; batas berlaku untuk unggahan baru dan divalidasi
-- kembali saat transaksi inspeksi disimpan.
update storage.buckets
set file_size_limit = 512000
where id = 'ops-tool-evidence';

create or replace function public.ops_tool_validate_photo_paths(
  p_contract_id uuid, p_up3_id uuid, p_ulp_id uuid, p_paths jsonb
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_path text;
  v_prefix text;
  v_size bigint;
begin
  if p_paths is null or jsonb_typeof(p_paths) <> 'array' then
    raise exception 'Minimal satu foto bukti wajib diunggah';
  end if;
  if jsonb_array_length(p_paths) < 1 or jsonb_array_length(p_paths) > 5 then
    raise exception 'Foto bukti harus berjumlah 1 sampai 5';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_paths) e
    where jsonb_typeof(e.value) <> 'string'
  ) then
    raise exception 'Path foto bukti tidak valid';
  end if;

  v_prefix := p_contract_id::text || '/' || p_up3_id::text || '/' || p_ulp_id::text || '/';
  for v_path in select jsonb_array_elements_text(p_paths) loop
    if v_path = '' or v_path like '%..%' or v_path not like v_prefix || '%' then
      raise exception 'Foto bukti berada di luar scope ULP ini';
    end if;

    select case
      when o.metadata->>'size' ~ '^[0-9]+$' then (o.metadata->>'size')::bigint
      else null
    end
    into v_size
    from storage.objects o
    where o.bucket_id = 'ops-tool-evidence' and o.name = v_path;

    if not found then
      raise exception 'Foto bukti tidak ditemukan di penyimpanan';
    end if;
    if v_size is null or v_size > 512000 then
      raise exception 'Ukuran foto bukti maksimal 500 KB';
    end if;
  end loop;
end;
$$;
