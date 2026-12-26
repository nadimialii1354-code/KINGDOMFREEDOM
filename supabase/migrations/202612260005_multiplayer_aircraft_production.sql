do $aircraft$
declare
 f text;
 old_text text;
 new_text text;
begin
 select pg_get_functiondef(p.oid) into f
 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public' and p.proname='world_field_v8';

 old_text := $old$elsif action not in ('poll','join','offer','accept','canceldeal','stance','construct','train','design','policy','market','declare','truce','tradepact','alliance','template','commander','marshal','assign','stage','muster','march','assault','return','build','sail','speed','order','recall','strike','patrol','raid','service','armor','blockade','escort','landing') then raise exception 'invalid';end if;$old$;
 new_text := $new$elsif action not in ('poll','join','offer','accept','canceldeal','stance','construct','train','design','policy','market','declare','truce','tradepact','alliance','template','commander','marshal','assign','stage','muster','march','assault','return','build','sail','speed','order','recall','strike','patrol','raid','service','aircraft','armor','blockade','escort','landing') then raise exception 'invalid';end if;$new$;
 if position(old_text in f)=0 then raise exception 'aircraft action allowlist anchor missing';end if;
 f:=replace(f,old_text,new_text);

 old_text := $old$   elsif action='service' then
     if amount is null or amount not between 1 and 3 then raise exception 'wing';end if;$old$;
 new_text := $new$   elsif action='aircraft' then
     if destination<>'jet' or amount is null or amount not between 1 and 3 or city is null then raise exception 'invalid';end if;
     place:=origin||':'||city;
     if world_match.owner40(r,place) is distinct from me then raise exception 'site';end if;
     if coalesce((r.campaign->'cities'->place->>'factory')::int,0)<1 then raise exception 'airbase';end if;
     select count(*) into extra from generate_series(4,6) slot
       where not (coalesce(r.wings,'{}'::jsonb) ? (me||':'||slot));
     if extra<amount then raise exception 'airlimit';end if;
     cost:=22*amount;steel_cost:=4*amount;aluminum_cost:=3*amount;fuel_cost:=5*amount;extra:=3*amount;
     stock:=coalesce(r.campaign->'stocks'->me,'{}'::jsonb);
     if cost>(r.money->>me)::int then raise exception 'cash';end if;
     if coalesce((stock->>'manpower')::int,0)<extra or coalesce((stock->>'steel')::int,0)<steel_cost
       or coalesce((stock->>'aluminum')::int,0)<aluminum_cost or coalesce((r.fuel->>me)::int,0)<fuel_cost then raise exception 'stock';end if;
     r.money:=r.money||jsonb_build_object(me,(r.money->>me)::int-cost);
     r.campaign:=jsonb_set(r.campaign,array['stocks',me],stock||jsonb_build_object(
       'manpower',(stock->>'manpower')::int-extra,'steel',(stock->>'steel')::int-steel_cost,
       'aluminum',(stock->>'aluminum')::int-aluminum_cost),true);
     r.fuel:=jsonb_set(r.fuel,array[me],to_jsonb((r.fuel->>me)::int-fuel_cost),true);
     for total in 1..amount loop
       idx:=4;
       while idx<=6 and (coalesce(r.wings,'{}'::jsonb) ? (me||':'||idx)) loop idx:=idx+1;end loop;
       if idx>6 then raise exception 'airlimit';end if;
       wing_id:=me||':'||idx;
       r.wings:=coalesce(r.wings,'{}'::jsonb)||jsonb_build_object(wing_id,jsonb_build_object(
         'hp',100,'fuel',100,'ready',r.elapsed+12,
         'fire',world_match.stat40(r.campaign,me,'jet',0),
         'armor',world_match.stat40(r.campaign,me,'jet',1),
         'engine',world_match.stat40(r.campaign,me,'jet',2),'result','تولید تازه'));
     end loop;
   elsif action='service' then
     if amount is null or amount not between 1 and 6 then raise exception 'wing';end if;$new$;
 if position(old_text in f)=0 then raise exception 'aircraft/service insertion anchor missing';end if;
 f:=replace(f,old_text,new_text);
 execute f;
end
$aircraft$;
