-- Transactional integration test. Roll back after running in a development database.
do $test$
declare
 a text:=replace(gen_random_uuid()::text,'-',''); b text:=replace(gen_random_uuid()::text,'-','');
 k text:=upper(substr(a,1,12)); s jsonb; ids jsonb; op jsonb; v jsonb;
 plan jsonb:='{"mode":"front","name":"کارزار","officers":["general-1"],"reserve":1,"prepare":12,"axes":[{"src":"Iran:2","dst":"Iraq:3"},{"src":"Iran:4","dst":"Iraq:2"}]}';
begin
 insert into world_match.field_rooms(code) values(k);
 perform public.world_field_v8('join',k,a,'Iran');
 perform public.world_field_v8('join',k,b,'Iraq');
 perform public.world_field_v8('ready',k,b);
 perform public.world_field_v8('start',k,a);
 perform public.world_field_v8('speed',k,a,amount=>0);
 s:=public.world_field_v8('muster',k,a,origin=>'Iran',destination=>'rifle',amount=>8);
 select jsonb_agg(key) into ids from jsonb_each(s->'field');
 perform public.world_field_v8('assign',k,a,origin=>ids::text,destination=>'general-1',city=>1);
 begin
  perform public.world_field_v8('corps',k,a,origin=>jsonb_set(plan,'{axes,0,dst}','"France:1"')::text,destination=>'1');
  raise exception 'accepted disconnected front';
 exception when raise_exception then if sqlerrm<>'adjacent' then raise;end if;end;
 s:=public.world_field_v8('corps',k,a,origin=>plan::text,destination=>'1');
 assert s#>>'{campaign,operations,1,execute}'='false';
 s:=public.world_field_v8('poll',k,b);
 assert s#>'{campaign,operations}'='{}'::jsonb;
 update world_match.field_rooms set opened=clock_timestamp()-interval '48 seconds',rate=1 where code=k;
 s:=public.world_field_v8('speed',k,a,amount=>0);
 op:=s#>'{campaign,operations,1}';
 assert op->>'status'='holding' and s->'moves'='{}'::jsonb,op;
 assert (select count(*) from jsonb_each(s->'field') where value->>'staged'='Iraq:3')=4;
 assert (select count(*) from jsonb_each(s->'field') where value->>'staged'='Iraq:2')=4;
 perform public.world_field_v8('corps',k,a,origin=>'{"mode":"launch"}',destination=>'1');
 update world_match.field_rooms set opened=clock_timestamp()-interval '4 seconds',rate=1 where code=k;
 s:=public.world_field_v8('speed',k,a,amount=>0);
 assert s#>>'{campaign,operations,1,axes,0,status}'='declare' and s->'moves'='{}'::jsonb,s#>'{campaign,operations}';
 perform public.world_field_v8('declare',k,a,destination=>'Iraq');
 update world_match.field_rooms set opened=clock_timestamp()-interval '20 seconds',rate=1 where code=k;
 s:=public.world_field_v8('speed',k,a,amount=>0);
 assert s#>>'{campaign,operations,1,axes,0,status}'='countdown' and s->'moves'='{}'::jsonb;
 update world_match.field_rooms set opened=clock_timestamp()-interval '9 seconds',rate=1 where code=k;
 s:=public.world_field_v8('speed',k,a,amount=>0);
 assert (select count(*) from jsonb_each(s->'moves') where value->>'units'='3' and value->>'planning'='30')=2,s#>'{campaign,operations}';
 assert (select count(*) from jsonb_each(s->'field'))=2;
 assert not exists(select from jsonb_each(s->'moves') where value ? 'detachment');
 update world_match.field_rooms set opened=clock_timestamp()-interval '38 seconds',rate=1 where code=k;
 s:=public.world_field_v8('speed',k,a,amount=>0);
 assert s->'moves'='{}'::jsonb,s->'moves';
 assert (select count(*) from jsonb_each(s->'field'))>=2;
 delete from world_match.field_rooms where code=k;
end $test$;

-- Test standby, pause/resume, low supply, and a pre-existing single-city assignment.
do $test$
declare a text:=replace(gen_random_uuid()::text,'-','');b text:=replace(gen_random_uuid()::text,'-','');
 k text:=upper(substr(a,1,12)); s jsonb; ids jsonb;
 plan text:='{"mode":"front","name":"مرز","officers":["general-1"],"reserve":0,"prepare":0,"axes":[{"src":"Iran:2","dst":"Iraq:3"}]}';
begin
 insert into world_match.field_rooms(code) values(k);
 perform public.world_field_v8('join',k,a,'Iran');
 perform public.world_field_v8('join',k,b,'Iraq');
 perform public.world_field_v8('ready',k,b);
 perform public.world_field_v8('start',k,a);
 perform public.world_field_v8('speed',k,a,amount=>0);
 s:=public.world_field_v8('muster',k,a,origin=>'Iran',destination=>'rifle',amount=>4);
 select jsonb_agg(key) into ids from jsonb_each(s->'field');
 perform public.world_field_v8('assign',k,a,origin=>ids::text,destination=>'general-1',city=>1);
 perform public.world_field_v8('corps',k,a,origin=>'{"mode":"defend","name":"پایتخت","officers":["general-2"],"path":["Iran:0"]}',destination=>'2');
 perform public.world_field_v8('corps',k,a,origin=>plan,destination=>'1');
 begin
  perform public.world_field_v8('corps',k,a,origin=>plan,destination=>'3');
  raise exception 'accepted shared commander';
 exception when raise_exception then if sqlerrm<>'busy44' then raise;end if;end;
 perform public.world_field_v8('declare',k,a,destination=>'Iraq');
 perform public.world_field_v8('corps',k,a,origin=>'{"mode":"launch"}',destination=>'1');
 perform public.world_field_v8('corps',k,a,origin=>'{"mode":"standby"}',destination=>'1');
 update world_match.field_rooms set opened=clock_timestamp()-interval '48 seconds',rate=1 where code=k;
 s:=public.world_field_v8('speed',k,a,amount=>0);
 assert s#>>'{campaign,operations,1,status}'='holding' and s->'moves'='{}'::jsonb;
 assert s#>>'{campaign,operations,2,status}'='empty';
 perform public.world_field_v8('corps',k,a,origin=>'{"mode":"pause"}',destination=>'1');
 s:=public.world_field_v8('corps',k,a,origin=>'{"mode":"resume"}',destination=>'1');
 assert s#>>'{campaign,operations,1,execute}'='false' and s#>>'{campaign,operations,1,axes,0,bonus}'='0';
 update world_match.field_rooms set field=jsonb_set(field,array[ids->>0,'supply'],'10') where code=k;
 perform public.world_field_v8('corps',k,a,origin=>'{"mode":"launch"}',destination=>'1');
 update world_match.field_rooms set opened=clock_timestamp()-interval '5 seconds',rate=1 where code=k;
 s:=public.world_field_v8('speed',k,a,amount=>0);
 assert s#>>'{campaign,operations,1,axes,0,status}'='supply' and s->'moves'='{}'::jsonb;
 delete from world_match.field_rooms where code=k;
end $test$;
