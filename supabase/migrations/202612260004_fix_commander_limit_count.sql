do $fix$
declare
 f text;
 old_text text;
 new_text text;
begin
 select pg_get_functiondef(p.oid) into f
 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='world_match' and p.proname='manage40';
 old_text := $old$if jsonb_object_length(coalesce(c->'armies'->p,'{}'::jsonb))>=8 then raise exception 'generals';end if;$old$;
 new_text := $new$select count(*) into unit_count from jsonb_object_keys(coalesce(c->'armies'->p,'{}'::jsonb));
   if unit_count>=8 then raise exception 'generals';end if;$new$;
 if position(old_text in f)=0 then raise exception 'commander limit fix anchor missing'; end if;
 f:=replace(f,old_text,new_text);
 execute f;
end
$fix$;
