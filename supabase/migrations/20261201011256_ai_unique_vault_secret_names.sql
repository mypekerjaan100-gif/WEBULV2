-- Nama Vault harus unik secara global. Jalur create sebelumnya memakai nama
-- statis sehingga key kedua untuk provider mana pun gagal pada secrets_name_idx.
-- Secret lama tidak disentuh; update tetap berdasarkan secret_id.

create or replace function public.ai_save_settings(
  p_provider text,
  p_model text,
  p_base_url text,
  p_api_key text default '',
  p_enabled boolean default true
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  s ai_private.settings;
  k ai_private.api_keys;
  v_provider text := lower(btrim(coalesce(p_provider,'')));
  v_model text := btrim(coalesce(p_model,''));
  v_key text := btrim(coalesce(p_api_key,''));
  v_url text;
  v_secret_id uuid;
  v_position integer;
begin
  if not public.auth_is_super_admin() then
    raise exception 'Hanya Super Admin yang dapat mengubah pengaturan AI.' using errcode='42501';
  end if;
  if v_provider not in ('gemini','deepseek','grok') then
    raise exception 'Penyedia AI tidak valid.';
  end if;
  if v_model !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$' then
    raise exception 'Nama model AI tidak valid.';
  end if;
  v_url := ai_private.normalize_base_url(v_provider, p_base_url);

  select * into s from ai_private.settings where id;

  -- Kompatibilitas klien lama: key yang dikirim lewat simpan pengaturan
  -- menggantikan key utama pada penyedia yang dipilih.
  if v_key <> '' then
    if length(v_key) < 8 or length(v_key) > 500 then
      raise exception 'API key harus terdiri dari 8 sampai 500 karakter.';
    end if;
    select * into k from ai_private.api_keys
    where provider = v_provider order by position, created_at limit 1;
    if found then
      perform vault.update_secret(k.secret_id, v_key, 'ai-provider-api-key', 'API key penyedia AI');
      update ai_private.api_keys set
        hint = '••••' || right(v_key, 4),
        enabled = true,
        status = 'active',
        cooldown_until = null,
        last_error = null
      where id = k.id;
    else
      v_secret_id := vault.create_secret(
        v_key,
        pg_catalog.format('ai-provider-api-key-%s-%s', v_provider, pg_catalog.gen_random_uuid()),
        'API key penyedia AI'
      );
      select coalesce(max(position) + 1, 0) into v_position from ai_private.api_keys where provider = v_provider;
      insert into ai_private.api_keys(provider, secret_id, hint, label, position, enabled, created_by)
      values (v_provider, v_secret_id, '••••' || right(v_key, 4), 'Utama', v_position, true, auth.uid());
    end if;
  end if;

  if p_enabled and not exists(
    select 1 from ai_private.api_keys k where k.provider = v_provider and k.enabled
  ) then
    raise exception 'Tambahkan API key terlebih dahulu sebelum mengaktifkan AI.';
  end if;

  update ai_private.settings set
    provider = v_provider,
    model = v_model,
    base_url = v_url,
    enabled = p_enabled,
    last_test_at = null,
    last_test_ok = null,
    last_test_message = null,
    updated_at = now(),
    updated_by = auth.uid()
  where id;

  return public.ai_get_settings();
end $$;
revoke all on function public.ai_save_settings(text,text,text,text,boolean) from public, anon;
grant execute on function public.ai_save_settings(text,text,text,text,boolean) to authenticated;

create or replace function public.ai_add_api_key(
  p_provider text,
  p_api_key text,
  p_label text default ''
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_provider text := lower(btrim(coalesce(p_provider,'')));
  v_key text := btrim(coalesce(p_api_key,''));
  v_label text := left(btrim(coalesce(p_label,'')), 80);
  v_secret_id uuid;
  v_position integer;
begin
  if not public.auth_is_super_admin() then
    raise exception 'Hanya Super Admin yang dapat menambah API key AI.' using errcode='42501';
  end if;
  if v_provider not in ('gemini','deepseek','grok') then
    raise exception 'Penyedia AI tidak valid.';
  end if;
  if length(v_key) < 8 or length(v_key) > 500 then
    raise exception 'API key harus terdiri dari 8 sampai 500 karakter.';
  end if;
  if (select count(*) from ai_private.api_keys where provider = v_provider) >= 10 then
    raise exception 'Maksimal 10 API key untuk setiap penyedia.';
  end if;
  v_secret_id := vault.create_secret(
    v_key,
    pg_catalog.format('ai-provider-api-key-%s-%s', v_provider, pg_catalog.gen_random_uuid()),
    'API key penyedia AI'
  );
  select coalesce(max(position) + 1, 0) into v_position from ai_private.api_keys where provider = v_provider;
  insert into ai_private.api_keys(provider, secret_id, hint, label, position, enabled, created_by)
  values (v_provider, v_secret_id, '••••' || right(v_key, 4), v_label, v_position, true, auth.uid());
  return public.ai_get_settings();
end $$;
revoke all on function public.ai_add_api_key(text,text,text) from public, anon;
grant execute on function public.ai_add_api_key(text,text,text) to authenticated;
