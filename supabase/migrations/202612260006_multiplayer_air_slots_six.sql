do $slots$
declare
 f text;
 old_range text;
 new_range text;
 old_loop text;
 new_loop text;
begin
 select pg_get_functiondef(p.oid) into f
 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='world_match' and p.proname='deploy_v8';

 old_range := $old$if amount is null or amount not between 0 and 3 then raise exception 'wing';end if;$old$;
 new_range := $new$if amount is null or amount not between 0 and 6 then raise exception 'wing';end if;$new$;
 if position(old_range in f)=0 then raise exception 'air slot range anchor missing';end if;
 f:=replace(f,old_range,new_range);

 old_loop := $old$for n in 1..3 loop$old$;
 new_loop := $new$for n in 1..6 loop$new$;
 if position(old_loop in f)=0 then raise exception 'air slot loop anchor missing';end if;
 f:=replace(f,old_loop,new_loop);
 execute f;
end
$slots$;
