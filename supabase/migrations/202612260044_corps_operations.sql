-- Corps orders are private, keyed by player and one of four slots. Existing rooms
-- need no backfill. All actions run under world_field_v8's existing row lock.
create or replace function world_match.corps44(r world_match.field_rooms,p text,slot text,payload text)
returns world_match.field_rooms language plpgsql set search_path='' as $$
declare
 plans jsonb:=coalesce(r.campaign->'operations','{}');
 mine jsonb:=coalesce(plans->p,'{}');
 op jsonb; officers jsonb; path jsonb; k text; prev text; label text; mode text;
begin
 if r.turn=0 or r.campaign is null or slot is null or slot not in ('1','2','3','4')
    or payload is null or length(payload)>1500 then raise exception 'plan44';end if;
 op:=payload::jsonb; mode:=op->>'mode';
 if mode='delete' then mine:=mine-slot;
 elsif mode in ('pause','resume') then
   if not(mine ? slot) then raise exception 'plan44';end if;
   mine:=jsonb_set(mine,array[slot],(mine->slot)||jsonb_build_object('active',mode='resume',
     'status',case when mode='resume' then 'ready' else 'paused' end));
 else
   officers:=op->'officers';path:=op->'path';label:=trim(op->>'name');
   if mode is null or mode not in ('attack','defend') or coalesce(length(label),0) not between 1 and 28
     or jsonb_typeof(officers) is distinct from 'array' or jsonb_typeof(path) is distinct from 'array'
   then raise exception 'plan44';end if;
   if jsonb_array_length(officers) not between 1 and 8 or jsonb_array_length(path) not between 1 and 9
     or (mode='attack' and jsonb_array_length(path)<2) or (mode='defend' and jsonb_array_length(path)<>1)
     or (select count(distinct value) from jsonb_array_elements_text(officers))<>jsonb_array_length(officers)
     or (select count(distinct value) from jsonb_array_elements_text(path))<>jsonb_array_length(path)
   then raise exception 'plan44';end if;
   for k in select jsonb_array_elements_text(officers) loop
     if (r.campaign->'armies'->p->k) is null then raise exception 'plan44';end if;
     if exists(select from jsonb_each(mine-slot) where value->'officers' ? k) then raise exception 'busy44';end if;
   end loop;
   for k in select jsonb_array_elements_text(path) loop
     if prev is null then
       if world_match.owner40(r,k) is distinct from p or not exists(select from world_match.front40 where id=k)
       then raise exception 'rally44';end if;
     elsif not exists(select from world_match.front40 where id=prev and edges ? k) then raise exception 'adjacent';
     end if;
     prev:=k;
   end loop;
   mine:=jsonb_set(mine,array[slot],jsonb_build_object('name',label,'mode',mode,'officers',officers,
     'path',path,'step',0,'active',true,'status','ready'));
 end if;
 r.campaign:=jsonb_set(r.campaign,'{operations}',jsonb_set(plans,array[p],mine));
 return r;
end $$;

-- Reverse breadth-first search. Only owned land can connect a formation to
-- its rally point. Each entry gives the next adjacent district, never a jump.
create or replace function world_match.routes44(r world_match.field_rooms,p text,goal text)
returns jsonb language plpgsql stable set search_path='' as $$
declare seen jsonb:='{}'; queue text[]:=array[goal]; i int:=1; k text; n text;
begin
 if world_match.owner40(r,goal) is distinct from p then return seen;end if;
 seen:=jsonb_build_object(goal,goal);
 while i<=cardinality(queue) loop
   k:=queue[i];i:=i+1;
   for n in select jsonb_object_keys(edges) from world_match.front40 where id=k loop
     if not(seen ? n) and world_match.owner40(r,n)=p then
       seen:=seen||jsonb_build_object(n,k);queue:=array_append(queue,n);
     end if;
   end loop;
 end loop;
 return seen;
end $$;

-- Keep the unit identifiers, commander, brigade class and the remaining HP.
-- The caller accounts for the city's garrison separately, so no HP is cloned.
create or replace function world_match.restore44(r world_match.field_rooms,obj jsonb,k text,hp numeric,sites jsonb,delay int)
returns world_match.field_rooms language plpgsql set search_path='' as $$
declare a text:=split_part(k,':',1); i int:=split_part(k,':',2)::int;
 pos jsonb:=sites->a->i; u jsonb; uid text; n int:=ceil(hp/100); share numeric;
begin
 if hp<=0 or pos is null then return r;end if;
 for uid,u in select key,value from jsonb_each(obj->'detachment') order by key limit n loop
   share:=ceil(hp/n);hp:=hp-share;n:=n-1;
   r.field:=jsonb_set(r.field,array[uid],(u-'x0'-'y0'-'staged')||jsonb_build_object(
     'area',a,'site',i,'x',pos->1,'y',pos->2,'start',r.elapsed,'due',r.elapsed+delay,
     'hp',share,'supply',greatest(0,coalesce((u->>'supply')::int,100)-8)));
 end loop;
 return r;
end $$;

create or replace function world_match.deployed44(r world_match.field_rooms,p text)
returns int language sql stable set search_path='' as $$
 select coalesce(sum((value->>'units')::int),0)::int from jsonb_each(r.orders)
 where value->>'owner'=p and value ? 'detachment'
$$;

-- Manual and staff orders share the same validation, geography and travel time.
create or replace function world_match.move44(r world_match.field_rooms,me text,action text,origin text,
 destination text,city int,tanks int,guns int,sites jsonb,coasts jsonb,allowed text[])
returns world_match.field_rooms language plpgsql set search_path='' as $$
declare
 ids text[]; uid text; u jsonb; types jsonb; arm int; ax numeric; ay numeric;
 from_key text; to_key text; edge jsonb; role40 text; loc int; bonus int; tech int;
 src text; sent int; travel int; dx numeric; dy numeric; hp numeric; garrison_hp numeric;
 commander_ids jsonb; commander_id text; commander_data jsonb; logistics_bonus int;
 det jsonb:='{}'; stock44 int:=0; motor44 int:=0; factor44 int; cut44 boolean;
 ammo44 int; need44 int; fuel44 int;
begin
     if origin is null or length(origin)>2200 or destination is null or not(destination=any(allowed)) or city is null or city<0 or city>=coalesce(jsonb_array_length(sites->destination),1) then raise exception 'invalid';end if;
     select array_agg(distinct v order by v) into ids from jsonb_array_elements_text(origin::jsonb) v;
     if coalesce(cardinality(ids),0) not between 1 and 48 then raise exception 'choose';end if;
     if action='march' and (world_match.owner40(r,destination||':'||city) is distinct from me or tanks is null or guns is null or tanks not between 0 and 1200000 or guns not between 0 and 600000) then raise exception 'target';end if;
     bonus:=0;tech:=0;loc:=null;types:='[]';arm:=0;ax:=0;ay:=0;src:=null;hp:=0;
     commander_ids:='[]'::jsonb;logistics_bonus:=0;
     foreach uid in array ids loop
       u:=r.field->uid;
       if u->>'owner' is distinct from me or (u->>'due')::numeric>r.elapsed then raise exception 'choose';end if;
       if src is null then src:=u->>'area';end if;
       if coasts->(u->>'area')->>0 is distinct from coasts->destination->>0 then raise exception 'sea_required';end if;
       from_key:=(u->>'area')||':'||coalesce(u->>'site','0');to_key:=destination||':'||city;
       role40:=coalesce(u->>'class',u->>'kind');
       if action='assault' then
         det:=det||jsonb_build_object(uid,u);
         stock44:=stock44+coalesce((u->>'supply')::int,100);
         if role40 in ('tank','mechanized') then motor44:=motor44+1;end if;
       end if;
       if r.campaign is not null then
         if world_match.owner40(r,from_key)<>me then raise exception 'choose';end if;
         if action<>'return' then perform world_match.check40(r,me,action,from_key,to_key);end if;
         if action='stage' then
           select edges->to_key into edge from world_match.front40 where id=from_key;
           if edge is null then raise exception 'adjacent';end if;
           tanks:=round((edge->>0)::numeric*1000);guns:=round((edge->>1)::numeric*1000);
         elsif action='march' then
           tanks:=round((sites->destination->city->>1)::numeric*1000);guns:=round((sites->destination->city->>2)::numeric*1000);
         elsif action='assault' then
           if loc is not null and loc<>coalesce((u->>'site')::int,0) then raise exception 'samebase';end if;
           loc:=coalesce((u->>'site')::int,0);
           if u ? 'commander' and u->>'commander' is not null then
             commander_id:=u->>'commander';
             commander_data:=r.campaign #> array['armies',me,commander_id];
             if commander_data is not null then
               if not (commander_ids ? commander_id) then commander_ids:=commander_ids||jsonb_build_array(commander_id);end if;
               bonus:=bonus+coalesce((commander_data->'skills'->>'attack')::int,0)*8;
               tech:=tech+coalesce((commander_data->'skills'->>'armor')::int,0)*6
                 +coalesce((commander_data->'skills'->>'defense')::int,0)*3;
               logistics_bonus:=logistics_bonus+coalesce((commander_data->'skills'->>'logistics')::int,0);
             end if;
           end if;
           bonus:=bonus+world_match.stat40(r.campaign,me,role40,0)*5+case role40 when 'guns' then 24 when 'mechanized' then 12 else 0 end;
           tech:=tech+world_match.stat40(r.campaign,me,role40,1)*4;
         end if;
       elsif action='stage' then raise exception 'invalid';end if;
       if action in ('march','stage') then
         dx:=tanks/1000.0-(u->>'x')::numeric;dy:=guns/1000.0-(u->>'y')::numeric;
         travel:=2+ceil(sqrt(dx*dx+dy*dy)/case when u->>'kind'='tank' then 4 else 2 end);
         commander_data:=case when u ? 'commander' then r.campaign #> array['armies',me,u->>'commander'] else null end;
         travel:=greatest(1,travel-world_match.stat40(r.campaign,me,role40,2)
           -case when role40='mechanized' then 2 else 0 end
           -coalesce((commander_data->'skills'->>'logistics')::int,0));
         r.field:=jsonb_set(r.field,array[uid],u||jsonb_build_object('staged',case when action='stage' then to_key end,'area',case when action='stage' then u->>'area' else destination end,'site',case when action='stage' then coalesce((u->>'site')::int,0) else city end,'x0',u->'x','y0',u->'y','x',tanks/1000.0,'y',guns/1000.0,'start',r.elapsed,'due',r.elapsed+travel));
       else
         if src<>u->>'area' then raise exception 'samebase';end if;
         r.field:=r.field-uid;types:=types||jsonb_build_array(u->>'kind');hp:=hp+coalesce((u->>'hp')::numeric,100);
         ax:=ax+(u->>'x')::numeric;ay:=ay+(u->>'y')::numeric;
         if u->>'kind'='tank' then arm:=arm+1;end if;
       end if;
     end loop;
     sent:=cardinality(ids);
     if action='return' then
       if src<>destination or r.board->src->>0 is distinct from me then raise exception 'target';end if;
       garrison_hp:=coalesce((r.board->src->>2)::numeric,(r.board->src->>1)::numeric*100);
       r.board:=jsonb_set(r.board,array[src],jsonb_build_array(me,(r.board->src->>1)::int+sent,garrison_hp+hp));
     elsif action='assault' then
       if (select count(*) from jsonb_each(r.orders) where value->>'owner'=me)>=8 then raise exception 'limit';end if;
       -- One ammunition crate per four units, one fuel per two motorized units.
       -- Missing supplies scale the fire and protection of this actual column.
       need44:=(sent+3)/4;
       ammo44:=least(need44,coalesce((r.campaign->'stocks'->me->>'ammo')::int,24));
       fuel44:=least((motor44+1)/2,coalesce((r.fuel->>me)::int,0));
       cut44:=not(world_match.routes44(r,me,me||':0') ? from_key);
       factor44:=greatest(25,100-(100-stock44/sent)*35/100
         -25*(need44-ammo44)/need44-20*greatest(0,motor44-2*fuel44)/sent
         -case when cut44 then 20 else 0 end);
       r.campaign:=jsonb_set(r.campaign,array['stocks',me,'ammo'],to_jsonb(coalesce((r.campaign->'stocks'->me->>'ammo')::int,24)-ammo44));
       r.fuel:=jsonb_set(r.fuel,array[me],to_jsonb((r.fuel->>me)::int-fuel44));
       ax:=ax/sent;ay:=ay/sent;
       dx:=ax-(sites->destination->city->>1)::numeric;dy:=ay-(sites->destination->city->>2)::numeric;
       travel:=greatest(1,5+coalesce(ceil(sqrt(dx*dx+dy*dy)/case when arm=sent then 5 else 3 end)::int,14)
         -floor(logistics_bonus/greatest(1,sent))::int);
       r.orders:=r.orders||jsonb_build_object(gen_random_uuid()::text,jsonb_build_object('src',src,'dst',destination,'owner',me,'units',sent,'initial',sent,'start',r.elapsed,'due',r.elapsed+travel,'tanks',arm,'guns',0,'hp',hp,'fighting',false,'kind','order','city',city,'base',coalesce(loc,0),'fire',bonus/sent,'armor',tech/sent,'detachment',det,'effectiveness',factor44,'roster',types,'commanders',commander_ids,'x',ax,'y',ay));
     end if;
 return r;
end $$;

-- Decide one step per formation on a four-hour simulation clock.
create or replace function world_match.staff44(r world_match.field_rooms,sites jsonb,coasts jsonb,allowed text[])
returns world_match.field_rooms language plpgsql set search_path='' as $$
declare p text; slot text; op jsonb; path jsonb; officers jsonb; step int; src text; dst text;
 k text; u jsonb; here text; waypoint text; routes jsonb; state text; act text;
 groups jsonb; ready jsonb; ids jsonb; moving boolean; isolated boolean; low boolean; err text;
begin
 for p in select jsonb_object_keys(r.campaign->'operations') loop
  if r.campaign->'subjects' ? p then continue;end if;
  for slot,op in select key,value from jsonb_each(r.campaign->'operations'->p)
    where (value->>'active')::boolean order by key loop
   path:=op->'path';officers:=op->'officers';step:=(op->>'step')::int;
   while path->>(step+1) is not null and world_match.owner40(r,path->>(step+1))=p loop step:=step+1;end loop;
   src:=path->>step;dst:=path->>(step+1);
   if world_match.owner40(r,src)<>p then state:='lost';
   elsif dst is null and op->>'mode'='attack' then state:='complete';
   elsif exists(select from jsonb_each(r.orders) o where o.value->>'owner'=p and
     o.value->'commanders' ?| array(select jsonb_array_elements_text(officers))) then state:='battle';
   else
    groups:='{}';ready:='[]';moving:=false;isolated:=false;low:=false;routes:=null;
    for k,u in select key,value from jsonb_each(r.field)
      where value->>'owner'=p and officers ? (value->>'commander') loop
      if (u->>'due')::numeric>r.elapsed then moving:=true;continue;end if;
      here:=(u->>'area')||':'||coalesce(u->>'site','0');
      if here<>src then
        if routes is null then routes:=world_match.routes44(r,p,src);end if;
        waypoint:=routes->>here;
        if waypoint is null then isolated:=true;continue;end if;
        groups:=jsonb_set(groups,array[waypoint],coalesce(groups->waypoint,'[]')||jsonb_build_array(k));
      elsif dst is not null and u->>'staged' is distinct from dst then
        groups:=jsonb_set(groups,array[dst],coalesce(groups->dst,'[]')||jsonb_build_array(k));
      else
        ready:=ready||jsonb_build_array(k);
        if coalesce((u->>'supply')::int,100)<15 then low:=true;end if;
      end if;
    end loop;
    begin
     for waypoint,ids in select key,value from jsonb_each(groups) loop
       act:=case when waypoint=dst then 'stage' else 'march' end;
       r:=world_match.move44(r,p,act,ids::text,split_part(waypoint,':',1),split_part(waypoint,':',2)::int,0,0,sites,coasts,allowed);
     end loop;
     if groups<>'{}' or moving then state:='moving';
     elsif isolated then state:='isolated';
     elsif ready='[]' then state:='empty';
     elsif dst is null then state:='holding';
     elsif low then state:='supply';
     elsif world_match.allied_v6(r.teams,p,world_match.owner40(r,dst)) then state:='ally';
     else
       r:=world_match.move44(r,p,'assault',ready::text,split_part(dst,':',1),split_part(dst,':',2)::int,0,0,sites,coasts,allowed);
       state:='battle';
     end if;
    exception when raise_exception then
     get stacked diagnostics err=message_text;
     if err not in ('adjacent','foothold','declare','countdown','limit','choose','sea_required','invalid','target','samebase') then raise;end if;
     state:=err;
    end;
   end if;
   op:=op||jsonb_build_object('step',step,'active',state not in ('complete','lost','ally'),'status',state);
   r.campaign:=jsonb_set(r.campaign,array['operations',p,slot],op);
  end loop;
 end loop;
 return r;
end $$;

-- A retreat ends the current plan; the player must explicitly resume it.
create or replace function world_match.halt44(c jsonb,p text,officers jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare slot text; op jsonb;
begin
 for slot,op in select key,value from jsonb_each(c->'operations'->p)
   where (value->>'active')::boolean and value->'officers' ?| array(select jsonb_array_elements_text(officers)) loop
    c:=jsonb_set(c,array['operations',p,slot],op||'{"active":false,"status":"retreat"}'::jsonb);
 end loop;
 return c;
end $$;

revoke all on function world_match.corps44(world_match.field_rooms,text,text,text),
 world_match.routes44(world_match.field_rooms,text,text),
 world_match.restore44(world_match.field_rooms,jsonb,text,numeric,jsonb,int),
 world_match.deployed44(world_match.field_rooms,text),
 world_match.move44(world_match.field_rooms,text,text,text,text,int,int,int,jsonb,jsonb,text[]),
 world_match.staff44(world_match.field_rooms,jsonb,jsonb,text[]),
 world_match.halt44(jsonb,text,jsonb) from public,anon,authenticated;

do $upgrade$
declare
 f text:=pg_get_functiondef('world_match.tick40(world_match.field_rooms,numeric,integer,jsonb)'::regprocedure);
 a text; b text;
begin
 a:=$old$ train_route text[];$old$;
 b:=$new$ routes44 jsonb; isolated44 boolean; train_route text[];$new$;
 if (length(f)-length(replace(f,a,'')))/length(a)<>1 then raise exception 'Unexpected v43 definition near %',left(a,65);end if;
 f:=replace(f,a,b);
 a:=$old$'supply',least(500,$old$;
 b:=$new$'ammo',least(100,coalesce((z->>'ammo')::int,24)+days*steel),
    'supply',least(500,$new$;
 if (length(f)-length(replace(f,a,'')))/length(a)<>1 then raise exception 'Unexpected v43 definition near %',left(a,65);end if;
 f:=replace(f,a,b);
 a:=$old$   for hub_key,hub_data in select$old$;
 b:=$new$   routes44:=world_match.routes44(r,p,p||':0');
   for hub_key,hub_data in select$new$;
 if (length(f)-length(replace(f,a,'')))/length(a)<>1 then raise exception 'Unexpected v43 definition near %',left(a,65);end if;
 f:=replace(f,a,b);
 a:=$old$where value->>'owner'=p and split_part(key,':',2)='0'$old$;
 b:=$new$where value->>'owner'=p and split_part(key,':',2)='0' and routes44 ? key$new$;
 if (length(f)-length(replace(f,a,'')))/length(a)<>1 then raise exception 'Unexpected v43 definition near %',left(a,65);end if;
 f:=replace(f,a,b);
 a:=$old$    hub_key:=null;hub_data:=null;$old$;
 b:=$new$    isolated44:=not(routes44 ? unit_place);
    hub_key:=null;hub_data:=null;$new$;
 if (length(f)-length(replace(f,a,'')))/length(a)<>1 then raise exception 'Unexpected v43 definition near %',left(a,65);end if;
 f:=replace(f,a,b);
 a:=$old$where value->>'owner'=p and (key=unit_place or exists($old$;
 b:=$new$where value->>'owner'=p and world_match.owner40(r,key)=p and world_match.owner40(r,unit_place)=p
       and coalesce((value->>'stock')::int,0)>0 and (key=unit_place or exists($new$;
 if (length(f)-length(replace(f,a,'')))/length(a)<>1 then raise exception 'Unexpected v43 definition near %',left(a,65);end if;
 f:=replace(f,a,b);
 a:=$old$case when unit_data->>'kind' in ('tank','mechanized') then 2 else 1 end$old$;
 b:=$new$(case when coalesce(unit_data->>'class',unit_data->>'kind') in ('tank','mechanized') then 2 else 1 end)+(case when isolated44 then 1 else 0 end)$new$;
 if (length(f)-length(replace(f,a,'')))/length(a)<>1 then raise exception 'Unexpected v43 definition near %',left(a,65);end if;
 f:=replace(f,a,b);
 a:=$old$jsonb_build_object('supply',greatest$old$;
 b:=$new$jsonb_build_object('isolated',isolated44,'supply',greatest$new$;
 if (length(f)-length(replace(f,a,'')))/length(a)<>1 then raise exception 'Unexpected v43 definition near %',left(a,65);end if;
 f:=replace(f,a,b);
 execute f;
end $upgrade$;

do $upgrade$
declare
 f text:=pg_get_functiondef('world_match.manage40(world_match.field_rooms,text,text,text,text,integer,integer,integer,integer)'::regprocedure);
 a text; b text;
begin
 a:=$old$where value->>'owner'=p)+n+$old$;
 b:=$new$where value->>'owner'=p)+world_match.deployed44(r,p)+n+$new$;
 if (length(f)-length(replace(f,a,'')))/length(a)<>1 then raise exception 'Unexpected v43 definition near %',left(a,65);end if;
 f:=replace(f,a,b);
 a:=$old$if hub_data is null or hub_data->>'owner' is distinct from p or dest_hub$old$;
 b:=$new$if world_match.owner40(r,k)<>p or world_match.owner40(r,dst)<>p or hub_data is null or hub_data->>'owner' is distinct from p or dest_hub$new$;
 if (length(f)-length(replace(f,a,'')))/length(a)<>1 then raise exception 'Unexpected v43 definition near %',left(a,65);end if;
 f:=replace(f,a,b);
 execute f;
end $upgrade$;

do $upgrade$
declare
 f text:=pg_get_functiondef('public.world_field_v8(text,text,text,text,text,text,integer,integer,integer,integer,integer,integer)'::regprocedure);
 a text; b text;
begin
 -- Extract movement code once. The replacement calls the same helper as the AI.
 a:=split_part(split_part(f,$mark$   elsif action in ('stage','march','assault','return') then$mark$,2),$mark$   elsif action='build' then$mark$,1);
 if position('world_match.check40' in a)=0 or position('commander_ids' in a)=0 then raise exception 'Unexpected movement branch';end if;
 f:=replace(f,a,E'\n     r:=world_match.move44(r,me,action,origin,destination,city,tanks,guns,sites,coasts,allowed);\n');
 a:=$old$ v40 jsonb;$old$;
 b:=$new$ pulse44 numeric; ticks44 int:=0; refuge44 text; managed44 boolean; remains44 numeric; 
 v40 jsonb;$new$;
 if (length(f)-length(replace(f,a,'')))/length(a)<>1 then raise exception 'Unexpected v43 definition near %',left(a,65);end if;
 f:=replace(f,a,b);
 a:=$old$('poll','join','offer'$old$;
 b:=$new$('poll','join','corps','offer'$new$;
 if (length(f)-length(replace(f,a,'')))/length(a)<>1 then raise exception 'Unexpected v43 definition near %',left(a,65);end if;
 f:=replace(f,a,b);
 a:=$old$    r.campaign:=world_match.normalize_logistics43(r.campaign,r.players);$old$;
 b:=$new$    r.campaign:=world_match.normalize_logistics43(r.campaign,r.players);
    foreach p in array r.players loop
      if not(r.campaign->'stocks'->p ? 'ammo') then
        r.campaign:=jsonb_set(r.campaign,array['stocks',p,'ammo'],'24');
      end if;
    end loop;$new$;
 if (length(f)-length(replace(f,a,'')))/length(a)<>1 then raise exception 'Unexpected v43 definition near %',left(a,65);end if;
 f:=replace(f,a,b);
 a:=$old$     add_days:=floor$old$;
 b:=$new$     -- Resolve arrivals first at a shared timestamp. Bound catch-up after long disconnects.
     pulse44:=(floor(r.elapsed/4)+1)*4;
     if ticks44<36 and pulse44<=until_time and (oid is null or pulse44<event_time)
        and jsonb_path_exists(coalesce(r.campaign->'operations','{}'),'$.*.* ? (@.active == true)') then
       event_time:=pulse44;oid:='staff';ticks44:=ticks44+1;
     end if;
     add_days:=floor$new$;
 if (length(f)-length(replace(f,a,'')))/length(a)<>1 then raise exception 'Unexpected v43 definition near %',left(a,65);end if;
 f:=replace(f,a,b);
 a:=$old$     if oid='naval' then$old$;
 b:=$new$     if oid='staff' then
       r:=world_match.staff44(r,sites,coasts,allowed);continue;
     end if;
     if oid='naval' then$new$;
 if (length(f)-length(replace(f,a,'')))/length(a)<>1 then raise exception 'Unexpected v43 definition near %',left(a,65);end if;
 f:=replace(f,a,b);
 a:=$old$   elsif action='assign' then$old$;
 b:=$new$   elsif action='assign' then
     if city is null or city not between 0 and 3 then raise exception 'plan44';end if;$new$;
 if (length(f)-length(replace(f,a,'')))/length(a)<>1 then raise exception 'Unexpected v43 definition near %',left(a,65);end if;
 f:=replace(f,a,b);
 a:=$old$u-'commander',true$old$;
 b:=$new$u-'commander'-'brigade',true$new$;
 if (length(f)-length(replace(f,a,'')))/length(a)<>1 then raise exception 'Unexpected v43 definition near %',left(a,65);end if;
 f:=replace(f,a,b);
 a:=$old$u||jsonb_build_object('commander',destination)$old$;
 b:=$new$u||jsonb_build_object('commander',destination,'brigade',greatest(1,city))$new$;
 if (length(f)-length(replace(f,a,'')))/length(a)<>1 then raise exception 'Unexpected v43 definition near %',left(a,65);end if;
 f:=replace(f,a,b);
 a:=$old$   elsif action='muster' then$old$;
 b:=$new$   elsif action='corps' then
     r:=world_match.corps44(r,me,destination,origin);
   elsif action='muster' then$new$;
 if (length(f)-length(replace(f,a,'')))/length(a)<>1 then raise exception 'Unexpected v43 definition near %',left(a,65);end if;
 f:=replace(f,a,b);
 a:=$old$where value->>'owner'=me)+amount+$old$;
 b:=$new$where value->>'owner'=me)+world_match.deployed44(r,me)+amount+$new$;
 if (length(f)-length(replace(f,a,'')))/length(a)<>1 then raise exception 'Unexpected v43 definition near %',left(a,65);end if;
 f:=replace(f,a,b);
 a:=$old$ return jsonb_build_object('campaign',r.campaign,$old$;
 b:=$new$ -- Redact commands only after saving the authoritative room.
 if r.campaign ? 'operations' then
   r.campaign:=jsonb_set(r.campaign,'{operations}',coalesce(r.campaign->'operations'->me,'{}'));
 end if;
 select coalesce(jsonb_object_agg(key,value-'detachment'),'{}') into r.orders from jsonb_each(r.orders);
 return jsonb_build_object('campaign',r.campaign,$new$;
 if (length(f)-length(replace(f,a,'')))/length(a)<>1 then raise exception 'Unexpected v43 definition near %',left(a,65);end if;
 f:=replace(f,a,b);
 a:=$old$       if kind in ('order','landing','armor') and world_match.owner40(r,from_key)=p then$old$;
 b:=$new$       if obj ? 'detachment' and world_match.owner40(r,from_key)=p then
         r:=world_match.restore44(r,obj,from_key,(obj->>'hp')::numeric,sites,4);
       elsif kind in ('order','landing','armor') and world_match.owner40(r,from_key)=p then$new$;
 if (length(f)-length(replace(f,a,'')))/length(a)<>1 then raise exception 'Unexpected v43 definition near %',left(a,65);end if;
 f:=replace(f,a,b);
 a:=$old$       defender_hp:=defender_hp+hp;held:=ceil(defender_hp/100)::int;$old$;
 b:=$new$       if obj ? 'detachment' and defender=p then
         r:=world_match.restore44(r,obj,place,hp,sites,3);
       else defender_hp:=defender_hp+hp;held:=ceil(defender_hp/100)::int;end if;$new$;
 if (length(f)-length(replace(f,a,'')))/length(a)<>1 then raise exception 'Unexpected v43 definition near %',left(a,65);end if;
 f:=replace(f,a,b);
 a:=$old$     if obj->>'kind' in ('order','armor','landing') then$old$;
 b:=$new$     if obj ? 'detachment' then
       r:=world_match.restore44(r,obj,place,(obj->>'hp')::numeric,sites,4);
       r.campaign:=world_match.halt44(r.campaign,me,obj->'commanders');
     elsif obj->>'kind' in ('order','armor','landing') then$new$;
 if (length(f)-length(replace(f,a,'')))/length(a)<>1 then raise exception 'Unexpected v43 definition near %',left(a,65);end if;
 f:=replace(f,a,b);
 a:=$old$or cell->>0 is distinct from me then raise exception 'late';$old$;
 b:=$new$or (case when obj ? 'detachment' then world_match.owner40(r,place) else cell->>0 end) is distinct from me then raise exception 'late';$new$;
 if (length(f)-length(replace(f,a,'')))/length(a)<>1 then raise exception 'Unexpected v43 definition near %',left(a,65);end if;
 f:=replace(f,a,b);
 a:=$old$if (r.campaign is not null and coalesce((u->>'site')::int,0)=idx) or (($old$;
 b:=$new$if (r.campaign is not null and coalesce((u->>'site')::int,0)=idx) or (r.campaign is null and (($new$;
 if (length(f)-length(replace(f,a,'')))/length(a)<>1 then raise exception 'Unexpected v43 definition near %',left(a,65);end if;
 f:=replace(f,a,b);
 a:=$old$::numeric)^2<=25 then$old$;
 b:=$new$::numeric)^2<=25) then$new$;
 if (length(f)-length(replace(f,a,'')))/length(a)<>1 then raise exception 'Unexpected v43 definition near %',left(a,65);end if;
 f:=replace(f,a,b);
 a:=$old$             held:=held+1;defender_hp:=$old$;
 b:=$new$             -- Assigned defenders absorb damage in the field instead of disappearing into a garrison.
             if exists(select from jsonb_each(r.campaign->'operations'->defender)
                 where (value->>'active')::boolean and value->>'mode'='defend'
                   and value->'officers' ? (u->>'commander')) then continue;end if;
             held:=held+1;defender_hp:=$new$;
 if (length(f)-length(replace(f,a,'')))/length(a)<>1 then raise exception 'Unexpected v43 definition near %',left(a,65);end if;
 f:=replace(f,a,b);
 a:=$old$       defender_hp:=greatest(0,defender_hp-damage);
       hp:=greatest(0,hp-defense_damage);$old$;
 b:=$new$       if obj ? 'effectiveness' then
         damage:=greatest(1,round(damage*(obj->>'effectiveness')::numeric/100)::int);
         defense_damage:=ceil(defense_damage*(200-(obj->>'effectiveness')::numeric)/100);
       end if;
       -- Defending formations screen the city and fall back along the safest
       -- open route. If surrounded, they stay and fight with their remaining HP.
       if r.campaign->'operations' ? defender then
         for uid,u in select key,value from jsonb_each(r.field)
           where value->>'owner'=defender and value->>'area'=dst and coalesce((value->>'site')::int,0)=idx
           and (value->>'due')::numeric<=event_time order by key loop
           managed44:=exists(select from jsonb_each(r.campaign->'operations'->defender)
             where (value->>'active')::boolean and value->>'mode'='defend' and value->'officers' ? (u->>'commander'));
           if not managed44 then continue;end if;
           remains44:=coalesce((u->>'hp')::numeric,100);
           if remains44<=35 or damage>=defender_hp+remains44 or (u->>'supply')::int<15 then
             refuge44:=world_match.routes44(r,defender,defender||':0')->>place;
             if refuge44 is null or refuge44=place then
               select e into refuge44 from world_match.front40 f cross join lateral jsonb_object_keys(f.edges) e
                where f.id=place and world_match.owner40(r,e)=defender
                order by coalesce((r.campaign->'hubs'->e->>'stock')::int,0) desc,e limit 1;
             end if;
             if refuge44 is not null and refuge44<>place then
               r:=world_match.restore44(r,jsonb_build_object('detachment',jsonb_build_object(uid,u)),refuge44,remains44,sites,6);
               r.campaign:=world_match.halt44(r.campaign,defender,jsonb_build_array(u->>'commander'));
               continue;
             end if;
           end if;
           extra:=least(damage,remains44,case when coalesce((u->>'supply')::int,100)<25 then 8 else 22 end);
           damage:=damage-extra;defense_damage:=defense_damage+case when extra>0 then 4 else 0 end;
           if remains44<=extra then r.field:=r.field-uid;
           else r.field:=jsonb_set(r.field,array[uid,'hp'],to_jsonb(remains44-extra));end if;
         end loop;
       end if;
       defender_hp:=greatest(0,defender_hp-damage);
       hp:=greatest(0,hp-defense_damage);$new$;
 if (length(f)-length(replace(f,a,'')))/length(a)<>1 then raise exception 'Unexpected v43 definition near %',left(a,65);end if;
 f:=replace(f,a,b);
 a:=$old$         held:=sent;defender:=p;defender_hp:=hp;$old$;
 b:=$new$         held:=sent;defender:=p;defender_hp:=hp;
         if obj ? 'detachment' and sent>1 then
           -- One survivor stays behind. The rest keep their original commands.
           held:=1;defender_hp:=least(100,hp);
           r:=world_match.restore44(r,obj,place,hp-defender_hp,sites,3);
         end if;$new$;
 if (length(f)-length(replace(f,a,'')))/length(a)<>1 then raise exception 'Unexpected v43 definition near %',left(a,65);end if;
 f:=replace(f,a,b);
 a:=$old$       elsif sent>0 then
         if obj ? 'roster' then$old$;
 b:=$new$       elsif obj ? 'detachment' and sent>0 and hp<=(obj->>'initial')::int*35
         and world_match.owner40(r,(obj->>'src')||':'||(obj->>'base'))=p then
         r:=world_match.restore44(r,obj,(obj->>'src')||':'||(obj->>'base'),hp,sites,6);
         r.campaign:=world_match.halt44(r.campaign,p,obj->'commanders');
       elsif sent>0 then
         if obj ? 'detachment' then
           select jsonb_object_agg(key,value) into roster_survivors from
            (select key,value from jsonb_each(obj->'detachment') order by key limit sent) survivors44;
           obj:=obj||jsonb_build_object('detachment',roster_survivors);
         end if;
         if obj ? 'roster' then$new$;
 if (length(f)-length(replace(f,a,'')))/length(a)<>1 then raise exception 'Unexpected v43 definition near %',left(a,65);end if;
 f:=replace(f,a,b);
 execute f;
end $upgrade$;
