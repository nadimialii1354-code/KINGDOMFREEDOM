do $migration$
declare
  f text;
  old_text text;
  new_text text;
begin
  select pg_get_functiondef(p.oid) into f
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='world_match' and p.proname='manage40';

  old_text := $old$ res jsonb; amt int; foe text; t text; unit_count int; j int; x jsonb; step int; stock int;$old$;
  new_text := $new$ res jsonb; amt int; foe text; t text; unit_count int; j int; x jsonb; step int; stock int; fuel_cost int:=0; aluminum_cost int:=0;$new$;
  if position(old_text in f)=0 then raise exception 'manage40 declaration anchor missing'; end if;
  f:=replace(f,old_text,new_text);

  old_text := $old$elsif act='commander' then
   if length(trim(dst)) not between 1 and 25 or n not between 0 and 2 then raise exception 'invalid';end if;
   price:=4;c:=jsonb_set(c,array['leaders',p],jsonb_build_array(trim(dst),n));
 elsif act='template' then$old$;
  new_text := $new$elsif act='commander' then
   if length(trim(dst)) not between 1 and 25 or n not between 0 and 2 then raise exception 'invalid';end if;
   price:=4;c:=jsonb_set(c,array['leaders',p],jsonb_build_array(trim(dst),n));
 elsif act='marshal' then
   if length(trim(dst)) not between 1 and 25 or n not between 0 and 2 then raise exception 'invalid';end if;
   if jsonb_object_length(coalesce(c->'armies'->p,'{}'::jsonb))>=8 then raise exception 'generals';end if;
   if coalesce((res->>'manpower')::int,0)<2 then raise exception 'stock';end if;
   res:=jsonb_set(res,'{manpower}',to_jsonb((res->>'manpower')::int-2),true);
   t:=gen_random_uuid()::text;
   c:=jsonb_set(c,'{armies}',coalesce(c->'armies','{}'::jsonb),true);
   c:=jsonb_set(c,array['armies',p],coalesce(c->'armies'->p,'{}'::jsonb)||jsonb_build_object(t,jsonb_build_object('id',t,'name',trim(dst),'trait',n,'order','reserve','target','')),true);
   price:=12;
 elsif act='template' then$new$;
  if position(old_text in f)=0 then raise exception 'manage40 commander anchor missing'; end if;
  f:=replace(f,old_text,new_text);

  old_text := $old$     cost:=case dst when 'rifle' then 1 when 'tank' then 4 else 2 end;
     price:=(cost+1)*n;step:=6+cost*n;
     if (res->>'manpower')::int<n or (res->>'steel')::int<cost*n then raise exception 'stock';end if;
     res:=res||jsonb_build_object('manpower',(res->>'manpower')::int-n,'steel',(res->>'steel')::int-cost*n);$old$;
  new_text := $new$     cost:=case dst when 'rifle' then 1 when 'tank' then 4 else 2 end;
     price:=(cost+1)*n;step:=6+cost*n;
     fuel_cost:=case dst when 'tank' then 2 when 'mechanized' then 1 else 0 end*n;
     aluminum_cost:=case dst when 'aa' then 1 else 0 end*n;
     if coalesce((res->>'manpower')::int,0)<n or coalesce((res->>'steel')::int,0)<cost*n
       or coalesce((res->>'aluminum')::int,0)<aluminum_cost then raise exception 'stock';end if;
     if coalesce((r.fuel->>p)::int,0)<fuel_cost then raise exception 'fuel';end if;
     res:=res||jsonb_build_object('manpower',(res->>'manpower')::int-n,'steel',(res->>'steel')::int-cost*n,
       'aluminum',(res->>'aluminum')::int-aluminum_cost);
     if fuel_cost>0 then r.fuel:=jsonb_set(r.fuel,array[p],to_jsonb((r.fuel->>p)::int-fuel_cost),true);end if;$new$;
  if position(old_text in f)=0 then raise exception 'manage40 train anchor missing'; end if;
  f:=replace(f,old_text,new_text);
  execute f;

  select pg_get_functiondef(p.oid) into f
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname='world_field_v8';

  old_text := $old$fleet_snapshot jsonb;$old$;
  new_text := $new$fleet_snapshot jsonb; stock jsonb; steel_cost int; coal_cost int; aluminum_cost int; fuel_cost int;$new$;
  if position(old_text in f)=0 then raise exception 'world_field_v8 declaration anchor missing'; end if;
  f:=replace(f,old_text,new_text);

  old_text := $old$if action in ('offer','accept','canceldeal','stance','construct','train','design','policy','market','declare','truce','tradepact','alliance','template','commander') then$old$;
  new_text := $new$if action in ('offer','accept','canceldeal','stance','construct','train','design','policy','market','declare','truce','tradepact','alliance','template','commander','marshal') then$new$;
  if position(old_text in f)=0 then raise exception 'world_field_v8 manage40 dispatch anchor missing'; end if;
  f:=replace(f,old_text,new_text);

  old_text := $old$elsif action not in ('poll','join','offer','accept','canceldeal','stance','construct','train','design','policy','market','declare','truce','tradepact','alliance','template','commander','stage','muster','march','assault','return','build','sail','speed','order','recall','strike','patrol','raid','service','armor','blockade','escort','landing') then raise exception 'invalid';end if;$old$;
  new_text := $new$elsif action not in ('poll','join','offer','accept','canceldeal','stance','construct','train','design','policy','market','declare','truce','tradepact','alliance','template','commander','marshal','assign','stage','muster','march','assault','return','build','sail','speed','order','recall','strike','patrol','raid','service','armor','blockade','escort','landing') then raise exception 'invalid';end if;$new$;
  if position(old_text in f)=0 then raise exception 'world_field_v8 action allowlist anchor missing'; end if;
  f:=replace(f,old_text,new_text);

  old_text := $old$   elsif action in ('stage','march','assault','return') then$old$;
  new_text := $new$   elsif action='assign' then
     if origin is null or length(origin)>2200 or destination is null then raise exception 'invalid';end if;
     select array_agg(distinct v order by v) into ids from jsonb_array_elements_text(origin::jsonb) v;
     if coalesce(cardinality(ids),0) not between 1 and 48 then raise exception 'choose';end if;
     if destination<>'reserve' and not (coalesce(r.campaign->'armies'->me,'{}'::jsonb) ? destination) then raise exception 'invalid';end if;
     foreach uid in array ids loop
       u:=r.field->uid;
       if u is null or u->>'owner' is distinct from me or (u->>'due')::numeric>r.elapsed then raise exception 'choose';end if;
       if destination='reserve' then
         r.field:=jsonb_set(r.field,array[uid],u-'commander',true);
       else
         r.field:=jsonb_set(r.field,array[uid],u||jsonb_build_object('commander',destination),true);
       end if;
     end loop;
   elsif action in ('stage','march','assault','return') then$new$;
  if position(old_text in f)=0 then raise exception 'world_field_v8 assign anchor missing'; end if;
  f:=replace(f,old_text,new_text);

  old_text := $old$     cost:=case destination when 'dock' then 18 when 'cargo' then 12 when 'sub' then 24 when 'war' then 20 else 48 end;
     if cost>(r.money->>me)::int then raise exception 'cash';end if;
     r.money:=r.money||jsonb_build_object(me,(r.money->>me)::int-cost);$old$;
  new_text := $new$     cost:=case destination when 'dock' then 18 when 'cargo' then 12 when 'sub' then 24 when 'war' then 20 else 48 end;
     steel_cost:=case destination when 'dock' then 10 when 'cargo' then 8 when 'sub' then 16 when 'war' then 12 else 24 end;
     coal_cost:=case destination when 'dock' then 4 when 'cargo' then 2 when 'sub' then 3 when 'war' then 2 else 4 end;
     aluminum_cost:=case destination when 'cargo' then 1 when 'sub' then 4 when 'war' then 2 when 'carrier' then 8 else 0 end;
     fuel_cost:=case destination when 'sub' then 3 when 'war' then 2 when 'carrier' then 5 else 0 end;
     stock:=coalesce(r.campaign->'stocks'->me,'{}'::jsonb);
     if cost>(r.money->>me)::int then raise exception 'cash';end if;
     if coalesce((stock->>'steel')::int,0)<steel_cost or coalesce((stock->>'coal')::int,0)<coal_cost
       or coalesce((stock->>'aluminum')::int,0)<aluminum_cost or coalesce((r.fuel->>me)::int,0)<fuel_cost then raise exception 'stock';end if;
     r.money:=r.money||jsonb_build_object(me,(r.money->>me)::int-cost);
     r.campaign:=jsonb_set(r.campaign,array['stocks',me],stock||jsonb_build_object(
       'steel',(stock->>'steel')::int-steel_cost,'coal',(stock->>'coal')::int-coal_cost,
       'aluminum',(stock->>'aluminum')::int-aluminum_cost),true);
     if fuel_cost>0 then r.fuel:=jsonb_set(r.fuel,array[me],to_jsonb((r.fuel->>me)::int-fuel_cost),true);end if;$new$;
  if position(old_text in f)=0 then raise exception 'world_field_v8 ship cost anchor missing'; end if;
  f:=replace(f,old_text,new_text);

  old_text := $old$ -- Advance the authoritative clock only once under the room row lock.$old$;
  new_text := $new$ if r.turn>0 and r.campaign is not null then
   r.campaign:=jsonb_set(r.campaign,'{armies}',coalesce(r.campaign->'armies','{}'::jsonb),true);
   foreach p in array r.players loop
     if not (r.campaign->'armies' ? p) then
       r.campaign:=jsonb_set(r.campaign,array['armies',p],jsonb_build_object(
         'general-1',jsonb_build_object('id','general-1','name','فرمانده آرمان','trait',0,'order','reserve','target',''),
         'general-2',jsonb_build_object('id','general-2','name','فرمانده راد','trait',1,'order','reserve','target',''),
         'general-3',jsonb_build_object('id','general-3','name','فرمانده کیان','trait',2,'order','reserve','target','')
       ),true);
     end if;
   end loop;
 end if;

 -- Advance the authoritative clock only once under the room row lock.$new$;
  if position(old_text in f)=0 then raise exception 'world_field_v8 clock anchor missing'; end if;
  f:=replace(f,old_text,new_text);
  execute f;
end
$migration$;
