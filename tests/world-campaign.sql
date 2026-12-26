-- Run on an isolated migrated test database. Two tickets, no permanent room.
begin;
do $test$
declare
 a text:=replace(gen_random_uuid()::text,'-',''); b text:=replace(gen_random_uuid()::text,'-','');
 r jsonb; code40 text; ids text; vessel text; h numeric;
begin
 r:=public.world_field_v8('create','',a,'Iran');code40:=r->>'pin';
 perform public.world_field_v8('join',code40,b,'Iraq');
 perform public.world_field_v8('ready',code40,b);
 r:=public.world_field_v8('start',code40,a);
 assert r->>'turn'='1';
 perform public.world_field_v8('construct',code40,a,'','Iran','factory',1);
 begin
   perform public.world_field_v8('construct',code40,a,'','Iran','farm',1);
   raise exception 'duplicate job accepted';
 exception when raise_exception then if sqlerrm<>'site' then raise;end if;end;
 perform public.world_field_v8('design',code40,a,'','Zagros','tank',3,-1,0,0,3,2);
 r:=public.world_field_v8('muster',code40,a,'','Iran','tank',4);
 select jsonb_agg(key)::text into ids from jsonb_each(r->'field');
 perform public.world_field_v8('march',code40,a,'',ids,'Iran',0,-1,2);
 begin
   perform public.world_field_v8('order',code40,a,'','Iran','Iraq',5);
   raise exception 'non-adjacent move accepted';
 exception when raise_exception then if sqlerrm<>'adjacent' then raise;end if;end;
 perform public.world_field_v8('declare',code40,a,'','','Iraq');
 r:=public.world_field_v8('speed',code40,a,'','','',0);h:=(r->>'elapsed')::numeric;
 update world_match.field_rooms set opened=opened-interval '60 seconds' where code=code40;
 r:=public.world_field_v8('poll',code40,b);
 assert h=(r->>'elapsed')::numeric and r->'campaign'->'wars' ? 'Iran|Iraq';
 perform public.world_field_v8('speed',code40,a,'','','',1);
 update world_match.field_rooms set opened=opened-interval '10 seconds' where code=code40;
 perform public.world_field_v8('stage',code40,a,'',ids,'Iraq',0,-1,3);
 update world_match.field_rooms set opened=opened-interval '11 seconds' where code=code40;
 begin
   perform public.world_field_v8('assault',code40,a,'',ids,'Iraq',0,-1,3);
   raise exception 'early attack accepted';
 exception when raise_exception then if sqlerrm<>'countdown' then raise;end if;end;
 update world_match.field_rooms set opened=opened-interval '6 seconds' where code=code40;
 r:=public.world_field_v8('assault',code40,a,'',ids,'Iraq',0,-1,3);
 assert r#>>'{campaign,cities,Iran:0,factory}'='1';
 update world_match.field_rooms set opened=opened-interval '36 seconds' where code=code40;
 r:=public.world_field_v8('build',code40,a,'','Iran','war',1);
 assert r#>>'{zones,Iraq:3,0}'='Iran';
 select key into vessel from jsonb_each(r->'fleet') where value->>'kind'='war';
 update world_match.field_rooms set opened=opened-interval '24 seconds' where code=code40;
 begin
   perform public.world_field_v8('sail',code40,a,'','',vessel,0,-1,38);
   raise exception 'inland transit accepted';
 exception when raise_exception then if sqlerrm<>'waterway' then raise;end if;end;
 perform public.world_field_v8('sail',code40,a,'','',vessel,0,-1,2);
 -- Isolate the last capture so this test does not depend on reinforcement balance.
 update world_match.field_rooms set board=jsonb_set(board,'{Iraq}','["Iraq",4,400]'),
  zones=jsonb_set(zones,'{Iraq:2}','["Iran",24,2400]') where code=code40;
 perform public.world_field_v8('order',code40,a,'','Iraq','Iraq',16,-1,0,2);
 update world_match.field_rooms set opened=opened-interval '80 seconds' where code=code40;
 r:=public.world_field_v8('poll',code40,b);
 assert r->>'winner'='Iran' and r#>>'{campaign,subjects,Iraq}'='Iran';
end $test$;
rollback;
