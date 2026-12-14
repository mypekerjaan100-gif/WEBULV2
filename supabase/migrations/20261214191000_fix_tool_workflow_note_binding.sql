-- Hindari ambiguitas antara variabel PL/pgSQL `note` dan kolom issue.note.
do $$
declare
  signature regprocedure;
  definition text;
begin
  foreach signature in array array[
    'public.ops_advance_tool_issue(uuid,text,timestamptz,text,jsonb,integer)'::regprocedure,
    'public.ops_resolve_tool_issue(uuid,timestamptz,text,jsonb,integer)'::regprocedure
  ] loop
    definition:=pg_get_functiondef(signature);
    if position('note text:=btrim' in definition)=0 then
      raise exception 'Unexpected note binding in %',signature;
    end if;
    definition:=replace(definition,'note text:=btrim','v_note text:=btrim');
    definition:=replace(definition,'length(note)','length(v_note)');
    definition:=replace(definition,'=note','=v_note');
    execute definition;
  end loop;
end
$$;
