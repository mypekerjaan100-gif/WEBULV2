-- Formulir tahap memakai presisi menit. Jam perangkat pengguna yang beberapa
-- detik lebih cepat tidak boleh membuat waktu menit berjalan ditolak, tetapi
-- menit yang benar-benar di masa depan tetap ditolak.
do $patch$
declare definition text;
begin
  definition:=pg_get_functiondef(
    'public.ops_advance_tool_issue(uuid,text,timestamptz,text,jsonb,integer)'::regprocedure
  );
  if position('or p_occurred_at>now()' in definition)=0 then
    raise exception 'Unexpected ops_advance_tool_issue future check';
  end if;
  definition:=replace(
    definition,
    'or p_occurred_at>now()',
    'or date_trunc(''minute'',p_occurred_at)>date_trunc(''minute'',now())'
  );
  execute definition;

  definition:=pg_get_functiondef(
    'public.ops_resolve_tool_issue(uuid,timestamptz,text,jsonb,integer)'::regprocedure
  );
  if position('or p_resolved_at>now()' in definition)=0 then
    raise exception 'Unexpected ops_resolve_tool_issue future check';
  end if;
  definition:=replace(
    definition,
    'or p_resolved_at>now()',
    'or date_trunc(''minute'',p_resolved_at)>date_trunc(''minute'',now())'
  );
  execute definition;
end
$patch$;
