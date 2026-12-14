-- Validator ini hanya helper internal untuk RPC inspeksi dan tidak boleh
-- tersedia sebagai endpoint Data API secara langsung.
revoke all on function public.ops_tool_validate_photo_paths(uuid,uuid,uuid,jsonb)
from public, anon, authenticated;
