-- Snapshot pemulihan untuk operasi reset BBM yang bersifat administratif.
-- Tabel berada di schema privat dan tidak dapat diakses melalui Data API.
create table if not exists bbm_private.reset_backups (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  target_ulp_id uuid not null,
  target_name text not null,
  reason text not null,
  payload jsonb not null,
  constraint reset_backups_target_name_required check (nullif(btrim(target_name), '') is not null),
  constraint reset_backups_reason_required check (nullif(btrim(reason), '') is not null),
  constraint reset_backups_payload_object check (jsonb_typeof(payload) = 'object')
);

comment on table bbm_private.reset_backups is
  'Snapshot privat sebelum reset administratif data laporan BBM.';

revoke all on table bbm_private.reset_backups from public, anon, authenticated;
revoke all on sequence bbm_private.reset_backups_id_seq from public, anon, authenticated;
