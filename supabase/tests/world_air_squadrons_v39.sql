-- Run in an isolated test database or inside BEGIN / ROLLBACK.
do $test$
declare
 a text:=replace(gen_random_uuid()::text,'-',''); b text:=replace(gen_random_uuid()::text,'-','');
 k text:=upper(substr(a,1,12)); state jsonb; vessel text; t numeric; i int; oid text;
begin
 insert into world_match.field_rooms(code) values(k);
 perform public.world_field_v8('join',k,a,'Iran');
 perform public.world_field_v8('join',k,b,'Iraq');
 perform public.world_field_v8('ready',k,b);
 perform public.world_field_v8('start',k,a);
 state:=public.world_field_v8('speed',k,a,amount=>0);
 assert state->'wings'->'Iran:1'->>'hp'='100' and state->'wings'->'Iraq:2'->>'fuel'='100';
 select key into vessel from jsonb_each(state->'fleet') where value->>'owner'='Iraq';
 begin
  perform public.world_field_v8('raid',k,b,origin=>'Iraq',destination=>vessel,amount=>1);
  raise exception 'friendly fire';
 exception when raise_exception then if sqlerrm<>'air_target' then raise;end if;end;
 perform public.world_field_v8('patrol',k,b,origin=>'Iraq',destination=>'Iraq',amount=>1);
 state:=public.world_field_v8('strike',k,a,origin=>'Iran',destination=>'Iraq',amount=>2);
 assert state->>'fuel'='22' and (state->'wings'->'Iran:2'->>'fuel')::int<100;
 begin
  perform public.world_field_v8('strike',k,a,origin=>'Iran',destination=>'Iraq',amount=>2);
  raise exception 'duplicate';
 exception when raise_exception then if sqlerrm<>'wing' then raise;end if;end;
 update world_match.field_rooms set opened=clock_timestamp()-interval '5 seconds',rate=1 where code=k;
 state:=public.world_field_v8('speed',k,a,amount=>0);
 assert state->'wings'->'Iran:2'->>'hp'='52' and state->'wings'->'Iraq:1'->>'hp'='66',state->'wings';
 assert state->'board'->'Iraq'->>2='3000';
 assert public.world_field_v8('poll',k,b)->'wings'=state->'wings';
 update world_match.field_rooms set opened=clock_timestamp()-interval '45 seconds',rate=1 where code=k;
 state:=public.world_field_v8('speed',k,a,amount=>0);
 state:=public.world_field_v8('service',k,a,amount=>2);
 assert state->'wings'->'Iran:2'->>'hp'='100' and state->>'money'='56';
 perform public.world_field_v8('raid',k,a,origin=>'Iran',destination=>vessel,amount=>1);
 perform public.world_field_v8('raid',k,a,origin=>'Iran',destination=>vessel,amount=>3);
 update world_match.field_rooms set opened=clock_timestamp()-interval '6 seconds',rate=1 where code=k;
 state:=public.world_field_v8('speed',k,a,amount=>0);
 assert state->'fleet'->vessel->>'sunk'='true' and state->'board'->'Iraq'->>0='Iraq',state->'fleet';
 delete from world_match.field_rooms where code=k;
end $test$;

-- Compatibility, evasion, repair lock, recall and reset.
do $test$
declare
 a text:=replace(gen_random_uuid()::text,'-',''); b text:=replace(gen_random_uuid()::text,'-','');
 k text:=upper(substr(a,1,12)); state jsonb; vessel text; oid text;
begin
 insert into world_match.field_rooms(code) values(k);
 perform public.world_field_v8('join',k,a,'Iran');
 perform public.world_field_v8('join',k,b,'Iraq');
 perform public.world_field_v8('ready',k,b);
 perform public.world_field_v8('start',k,a);
 perform public.world_field_v8('speed',k,a,amount=>0);
 perform public.world_field_v8('build',k,b,origin=>'Iraq',destination=>'war');
 update world_match.field_rooms set wings='{}',opened=clock_timestamp()-interval '25 seconds',rate=1 where code=k;
 state:=public.world_field_v8('speed',k,a,amount=>0);
 select key into strict vessel from jsonb_each(state->'fleet') where value->>'kind'='war';
 perform public.world_field_v8('raid',k,a,origin=>'Iran',destination=>vessel,amount=>1);
 perform public.world_field_v8('sail',k,b,destination=>vessel,city=>1);
 update world_match.field_rooms set opened=clock_timestamp()-interval '5 seconds',rate=1 where code=k;
 state:=public.world_field_v8('speed',k,a,amount=>0);
 assert state->'fleet'->vessel->>'hp'='100' and state->'wings'->'Iran:1'->>'result'='هدف جابه‌جا یا منهدم شد';
 state:=public.world_field_v8('strike',k,a,origin=>'Iran',destination=>'Iraq');
 select key into strict oid from jsonb_each(state->'moves') where value->>'wing'='Iran:2';
 state:=public.world_field_v8('recall',k,a,destination=>oid);
 assert not (state->'moves' ? oid) and (state->'wings'->'Iran:2'->>'ready')::numeric>(state->>'elapsed')::numeric;
 perform public.world_field_v8('strike',k,a,origin=>'Iran',destination=>'Iraq',amount=>3);
 update world_match.field_rooms set opened=clock_timestamp()-interval '10 seconds',rate=1 where code=k;
 state:=public.world_field_v8('speed',k,a,amount=>0);
 assert (state->'board'->'Iraq'->>2)::int=3152 and state->'wings'->'Iran:3'->>'hp'='94';
 perform public.world_field_v8('service',k,a,amount=>3);
 begin
  perform public.world_field_v8('strike',k,a,origin=>'Iran',destination=>'Iraq',amount=>3);
  raise exception 'repair bypass';
 exception when raise_exception then if sqlerrm<>'wing' then raise;end if;end;
 update world_match.field_rooms set winner='Iran' where code=k;
 state:=public.world_field_v8('rematch',k,a);
 assert state->'wings'='{}'::jsonb and state->'moves'='{}'::jsonb;
 delete from world_match.field_rooms where code=k;
end $test$;
