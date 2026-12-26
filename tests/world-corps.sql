-- Run after the v44 migration. Exercise the real two-ticket RPC and roll back.
begin;
do $test$
declare a text:=replace(gen_random_uuid()::text,'-',''); b text:=replace(gen_random_uuid()::text,'-','');
 code44 text; r jsonb; ids text; op text:='{"name":"West","officers":["general-1","general-2"],"mode":"attack","path":["Iran:2","Iraq:3","Iraq:0"]}';
begin
 r:=public.world_field_v8('create','',a,'Iran');code44:=r->>'pin';
 perform public.world_field_v8('join',code44,b,'Iraq');
 perform public.world_field_v8('ready',code44,b);
 perform public.world_field_v8('start',code44,a);
 perform public.world_field_v8('speed',code44,a,'','','',0);
 r:=public.world_field_v8('muster',code44,a,'','Iran','tank',8);
 select jsonb_agg(key)::text into ids from jsonb_each(r->'field');
 perform public.world_field_v8('assign',code44,a,'',ids,'general-1',0,-1,2);
 r:=public.world_field_v8('muster',code44,a,'','Iran','rifle',8);
 select jsonb_agg(key)::text into ids from jsonb_each(r->'field') where not(value ? 'commander');
 perform public.world_field_v8('assign',code44,a,'',ids,'general-2',0,-1,3);
 begin
   perform public.world_field_v8('corps',code44,a,'',replace(op,'Iran:2','Iran:0'),'1');
   raise exception 'non-adjacent path accepted';
 exception when raise_exception then if sqlerrm<>'adjacent' then raise;end if;end;
 perform public.world_field_v8('corps',code44,a,'',op,'1');
 begin
   perform public.world_field_v8('corps',code44,a,'',op,'2');
   raise exception 'double assignment accepted';
 exception when raise_exception then if sqlerrm<>'busy44' then raise;end if;end;
 r:=public.world_field_v8('poll',code44,b);
 assert r#>'{campaign,operations}'='{}'::jsonb,'enemy saw orders';
 perform public.world_field_v8('corps',code44,a,'','{"mode":"pause"}','1');
 perform public.world_field_v8('speed',code44,a,'','','',1);
 update world_match.field_rooms set opened=opened-interval '8 seconds' where code=code44;
 r:=public.world_field_v8('poll',code44,a);
 assert r#>>'{campaign,operations,1,status}'='paused';
 assert not exists(select from jsonb_each(r->'field') where value ? 'staged');
 perform public.world_field_v8('corps',code44,a,'','{"mode":"resume"}','1');
 update world_match.field_rooms set opened=opened-interval '28 seconds' where code=code44;
 r:=public.world_field_v8('poll',code44,a);
 assert r#>>'{campaign,operations,1,status}'='declare';
 assert (select count(*) from jsonb_each(r->'field') where value->>'staged'='Iraq:3')=16;
 perform public.world_field_v8('declare',code44,a,'','','Iraq');
 update world_match.field_rooms set opened=opened-interval '19 seconds' where code=code44;
 r:=public.world_field_v8('poll',code44,a);
 assert r->'moves'='{}'::jsonb and r#>>'{campaign,operations,1,status}'='countdown';
 update world_match.field_rooms set opened=opened-interval '10 seconds' where code=code44;
 r:=public.world_field_v8('poll',code44,a);
 assert exists(select from jsonb_each(r->'moves') where value->>'units'='16'
   and jsonb_array_length(value->'commanders')=2 and not(value ? 'detachment'));
 update world_match.field_rooms set opened=opened-interval '12 seconds' where code=code44;
 r:=public.world_field_v8('poll',code44,a);
 assert r#>>'{zones,Iraq:3,0}'='Iran';
 assert exists(select from jsonb_each(r->'field') where value->>'brigade' in ('2','3') and value->>'area'='Iraq');
 -- Set a weakened capital to isolate victory from day-to-day reinforcement balance.
 update world_match.field_rooms set board=jsonb_set(board,'{Iraq}','["Iraq",2,200]'),
  opened=opened-interval '45 seconds' where code=code44;
 r:=public.world_field_v8('poll',code44,b);
 assert r->>'winner'='Iran' and r#>>'{campaign,subjects,Iraq}'='Iran','capital was not taken';
end $test$;
rollback;

-- Split supply lines, tactical retreat, ammunition and recall.
begin;
do $test$
declare a text:=replace(gen_random_uuid()::text,'-',''); b text:=replace(gen_random_uuid()::text,'-','');
 code44 text; r jsonb; ids text; uid text; oid text; row44 world_match.field_rooms;
begin
 r:=public.world_field_v8('create','',a,'Iran');code44:=r->>'pin';
 perform public.world_field_v8('join',code44,b,'Iraq');
 perform public.world_field_v8('ready',code44,b);
 perform public.world_field_v8('start',code44,a);
 perform public.world_field_v8('speed',code44,a,'','','',0);
 r:=public.world_field_v8('muster',code44,a,'','Iran','tank',4);
 select jsonb_agg(key)::text into ids from jsonb_each(r->'field');
 perform public.world_field_v8('assign',code44,a,'',ids,'general-1',0,-1,2);
 perform public.world_field_v8('march',code44,a,'',ids,'Iran',0,-1,2);
 perform public.world_field_v8('declare',code44,a,'','','Iraq');
 update world_match.field_rooms set elapsed=30, fuel=jsonb_set(fuel,'{Iran}','0'),
   campaign=jsonb_set(campaign,'{stocks,Iran,ammo}','0') where code=code44;
 r:=public.world_field_v8('assault',code44,a,'',ids,'Iraq',0,-1,3);
 select key into oid from jsonb_each(r->'moves');
 assert (r->'moves'->oid->>'effectiveness')::int=55,'missing ammo/fuel penalty';
 r:=public.world_field_v8('recall',code44,a,'','',oid);
 assert (select count(*) from jsonb_each(r->'field') where value->>'brigade'='2')=4;
 -- Sever both Iranian land links to Tabriz. A captured hub cannot feed it.
 update world_match.field_rooms set zones='{"Iran:2":["Iraq",2],"Iran:3":["Iraq",2]}',
   campaign=campaign||'{"hubs":{"Iran:2":{"owner":"Iran","stock":20,"capacity":30}},
   "railways":{"Iran:2|Iran:4":{"owner":"Iran","level":1}}}'::jsonb,
   field=(select jsonb_object_agg(key,value||'{"site":4,"supply":70}'::jsonb) from jsonb_each(field))
   where code=code44 returning * into row44;
 row44:=world_match.tick40(row44,55,1,'{}');
 assert (select bool_and((value->>'isolated')::boolean and (value->>'supply')::int=34) from jsonb_each(row44.field));
 assert row44.campaign#>>'{hubs,Iran:2,stock}'='20';
 -- Weak defenders should retreat to Baghdad, not be absorbed into the garrison.
 update world_match.field_rooms set zones='{}',elapsed=55,field=(select jsonb_object_agg(key,value||'{"site":2}'::jsonb) from jsonb_each(field)) where code=code44;
 r:=public.world_field_v8('muster',code44,b,'','Iraq','rifle',1);
 select key into uid from jsonb_each(r->'field') where value->>'owner'='Iraq';
 perform public.world_field_v8('assign',code44,b,'',jsonb_build_array(uid)::text,'general-2');
 perform public.world_field_v8('corps',code44,b,'','{"name":"South","mode":"defend","officers":["general-2"],"path":["Iraq:3"]}','1');
 update world_match.field_rooms set field=jsonb_set(field,array[uid],(field->uid)||'{"site":3,"hp":25}'),
   fuel=jsonb_set(fuel,'{Iran}','30'),campaign=jsonb_set(campaign,'{stocks,Iran,ammo}','30') where code=code44;
 perform public.world_field_v8('assault',code44,a,'',ids,'Iraq',0,-1,3);
 perform public.world_field_v8('speed',code44,a,'','','',1);
 update world_match.field_rooms set opened=opened-interval '17 seconds' where code=code44;
 r:=public.world_field_v8('poll',code44,b);
 assert r#>>'{campaign,operations,1,status}'='retreat' and r->'field'->uid->>'site'='0','defense did not retreat';
end $test$;
rollback;
