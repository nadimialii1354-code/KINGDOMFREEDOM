create or replace function world_match.normalize_logistics43(campaign jsonb, players text[])
returns jsonb language plpgsql immutable set search_path=''
as $normalize$
declare p text; stock_data jsonb;
begin
 if campaign is null then return campaign;end if;
 campaign:=campaign||jsonb_build_object('railways',coalesce(campaign->'railways','{}'::jsonb),
  'hubs',coalesce(campaign->'hubs','{}'::jsonb),'trains',coalesce(campaign->'trains','{}'::jsonb));
 foreach p in array coalesce(players,array[]::text[]) loop
  stock_data:=coalesce(campaign->'stocks'->p,'{}'::jsonb);
  if not(stock_data ? 'supply') then stock_data:=stock_data||jsonb_build_object('supply',60);end if;
  campaign:=jsonb_set(campaign,array['stocks',p],stock_data,true);
 end loop;
 return campaign;
end
$normalize$;
;
CREATE OR REPLACE FUNCTION world_match.manage40(r world_match.field_rooms, p text, act text, src text, dst text, n integer, i integer, a integer, b integer)
 RETURNS world_match.field_rooms
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare c jsonb:=r.campaign; k text; v jsonb; price int:=0; cost int; kind text; lvl int; cash int:=(r.money->>p)::int;
 res jsonb; amt int; foe text; t text; unit_count int; j int; x jsonb; step int; stock int; fuel_cost int:=0; aluminum_cost int:=0; steel_need int:=0; coal_need int:=0;
 rail_key text; target_owner text; train_id text; train_data jsonb; hub_data jsonb; dest_hub jsonb;
 train_slot int; route_keys text[]; queue text[]; visited jsonb; node text; next_node text; head int; min_level int; travel int;
begin
 if c is null or r.turn<1 or c->'subjects' ? p or dst is null or src is null or n is null or a is null or b is null or i is null then raise exception 'invalid';end if;
 k:=src||':'||i;
 res:=c->'stocks'->p;
 if act in ('declare','truce','tradepact','alliance') then
   if dst=p or not exists(select from world_match.front40 where id=dst||':0') or c->'subjects' ? dst or (r.board ? dst and r.board->dst->>0<>dst) then raise exception 'target';end if;
   k:=world_match.pair40(p,dst);
   if act='declare' then
     if world_match.allied_v6(r.teams,p,dst) or c->'wars' ? k or coalesce((c->'peace'->>k)::numeric,0)>r.elapsed then raise exception 'treaty';end if;
     c:=jsonb_set(c,array['wars',k],to_jsonb(r.elapsed+24));
     c:=jsonb_set(c,'{trade}',(c->'trade')-k);c:=jsonb_set(c,'{deals}',(c->'deals')-k);
     c:=jsonb_set(c,'{offers}',(c->'offers')-k);
   else
     if act='truce' and not(c->'wars' ? k) or act<>'truce' and (c->'wars' ? k or not(dst=any(r.players))) then raise exception 'treaty';end if;
     if c->'offers'->>k=dst||':'||act or dst=any(r.bots) or not(dst=any(r.players)) then
       c:=jsonb_set(c,'{offers}',(c->'offers')-k);
       if act='truce' then
         if exists(select from jsonb_each(r.orders) o where o.value->>'owner' in (dst,p) and o.value->>'kind' not in ('patrol','escort')) then raise exception 'deployed';end if;
         c:=jsonb_set(c,'{wars}',(c->'wars')-k);
         c:=jsonb_set(c,array['peace',k],to_jsonb(r.elapsed+72));
         for t in select key from jsonb_each(r.sea) where value->>0 in (p,dst) and value->>2='blockade' loop r.sea:=r.sea-t;end loop;
       elsif act='alliance' then
         if r.teams ? p or r.teams ? dst or cardinality(r.players)<3 or (r.teams ?| r.players and r.teams::text like '%blue%' and r.teams::text like '%red%') then raise exception 'treaty';end if;
         t:=case when r.teams::text like '%blue%' then 'red' else 'blue' end;
         r.teams:=r.teams||jsonb_build_object(p,t,dst,t);
       else c:=jsonb_set(c,array['trade',k],'true');end if;
     else c:=jsonb_set(c,array['offers',k],to_jsonb(p||':'||act));end if;
   end if;
 elsif act='stance' then
   if dst not in ('rush','balanced','careful') then raise exception 'invalid';end if;
   c:=jsonb_set(c,array['stance',p],to_jsonb(dst));
 elsif act in ('offer','accept','canceldeal') then
   k:=world_match.pair40(p,src);
   if not(src=any(r.players)) or src=p or not(c->'trade' ? k) or c->'wars' ? k or c->'subjects' ? src then raise exception 'treaty';end if;
   if act='offer' then
     if dst not in ('steel','coal','aluminum','oil') or abs(n) not between 1 and 20 or src=any(r.bots) then raise exception 'invalid';end if;
     c:=jsonb_set(c,array['deals',k],jsonb_build_array(p,dst,n));
   elsif act='canceldeal' then
     c:=jsonb_set(c,'{deals}',(c->'deals')-k);
   else
     v:=c->'deals'->k;
     if v->>0 is distinct from src or v->>1 is distinct from dst or (v->>2)::int is distinct from n then raise exception 'stale';end if;
     if dst='oil' then
       amt:=(r.fuel->>p)::int-n;stock:=(r.fuel->>src)::int+n;
       if least(amt,stock)<0 or greatest(amt,stock)>80 then raise exception 'stock';end if;
       r.fuel:=r.fuel||jsonb_build_object(p,amt,src,stock);
     else
       amt:=(res->>dst)::int-n;stock:=(c->'stocks'->src->>dst)::int+n;
       if least(amt,stock)<0 or greatest(amt,stock)>500 then raise exception 'stock';end if;
       res:=jsonb_set(res,array[dst],to_jsonb(amt));c:=jsonb_set(c,array['stocks',src,dst],to_jsonb(stock));
     end if;
     price:=-n;
     if (r.money->>src)::int<n or (r.money->>src)::int-n>500 or cash+n>500 then raise exception 'cash';end if;
     r.money:=jsonb_set(r.money,array[src],to_jsonb((r.money->>src)::int-n));
     c:=jsonb_set(c,'{deals}',(c->'deals')-k);
   end if;
 elsif act='design' then
   if dst not in ('rifle','tank','jet','ship','at','guns','mechanized','aa') or length(trim(src)) not between 1 and 28 or least(n,a,b)<0 or greatest(n,a,b)>5 or n+a+b>8 then raise exception 'blueprint';end if;
   price:=n+a+b;
   if dst in ('jet','ship') then
     if (res->>'aluminum')::int<3 then raise exception 'stock';end if;
     res:=jsonb_set(res,'{aluminum}',to_jsonb((res->>'aluminum')::int-3));
   end if;
   c:=jsonb_set(c,array['designs',p||':'||dst],jsonb_build_array(n,a,b,trim(src)));
 elsif act='market' then
   if dst not in ('oil','steel','coal','aluminum','manpower') or abs(n) not between 1 and 20 or dst='manpower' and n<0 then raise exception 'invalid';end if;
   price:=case when n>0 then n*(case when dst='manpower' then 3 else 2 end) else n end;
   if dst='oil' then
     amt:=(r.fuel->>p)::int+n;
     if amt not between 0 and 80 then raise exception 'stock';end if;
     r.fuel:=jsonb_set(r.fuel,array[p],to_jsonb(amt));
   else
     amt:=(res->>dst)::int+n;
     if amt not between 0 and 500 then raise exception 'stock';end if;
     res:=jsonb_set(res,array[dst],to_jsonb(amt));
   end if;
 elsif act='policy' then
   if r.board->src->>0 is distinct from p or dst not in ('integrate','autonomy','extract') then raise exception 'invalid';end if;
   c:=jsonb_set(c,array['policy',src],to_jsonb(dst));
 elsif act='commander' then
   if length(trim(dst)) not between 1 and 25 or n not between 0 and 2 then raise exception 'invalid';end if;
   price:=4;c:=jsonb_set(c,array['leaders',p],jsonb_build_array(trim(dst),n));
 elsif act='marshal' then
   if length(trim(dst)) not between 1 and 25 or n not between 0 and 2 then raise exception 'invalid';end if;
   select count(*) into unit_count from jsonb_object_keys(coalesce(c->'armies'->p,'{}'::jsonb));
   if unit_count>=8 then raise exception 'generals';end if;
   if coalesce((res->>'manpower')::int,0)<2 then raise exception 'stock';end if;
   res:=jsonb_set(res,'{manpower}',to_jsonb((res->>'manpower')::int-2),true);
   t:=gen_random_uuid()::text;
   c:=jsonb_set(c,'{armies}',coalesce(c->'armies','{}'::jsonb),true);
   c:=jsonb_set(c,array['armies',p],coalesce(c->'armies'->p,'{}'::jsonb)||jsonb_build_object(t,jsonb_build_object(
     'id',t,'name',trim(dst),'trait',n,'order','reserve','target','',
     'xp',0,'level',1,'skillPoints',0,
     'skills',jsonb_build_object('attack',case when n=0 then 1 else 0 end,
       'defense',case when n=1 then 1 else 0 end,'armor',0,
       'logistics',case when n=2 then 1 else 0 end),
     'battles',0,'wins',0,'losses',0
   )),true);
   price:=12;
 elsif act='upgrade' then
   if dst not in ('attack','defense','armor','logistics')
      or not (coalesce(c->'armies'->p,'{}'::jsonb) ? src) then raise exception 'invalid';end if;
   x:=c->'armies'->p->src;
   if coalesce((x->>'skillPoints')::int,0)<1 then raise exception 'skillpoints';end if;
   if coalesce((x->'skills'->>dst)::int,0)>=5 then raise exception 'skillcap';end if;
   x:=jsonb_set(x,'{skills}',coalesce(x->'skills','{}'::jsonb)||
     jsonb_build_object(dst,coalesce((x->'skills'->>dst)::int,0)+1),true);
   x:=jsonb_set(x,'{skillPoints}',to_jsonb((x->>'skillPoints')::int-1),true);
   c:=jsonb_set(c,array['armies',p,src],x,true);
   price:=10;
 elsif act='rail' then
   if world_match.owner40(r,k)<>p or not exists(select from world_match.front40 where id=k) or c->'jobs' ? k then raise exception 'site';end if;
   if dst is null or not exists(select from world_match.front40 where id=k and edges ? dst) then raise exception 'adjacent';end if;
   target_owner:=world_match.owner40(r,dst);
   if target_owner is null or (target_owner<>p and not world_match.allied_v6(r.teams,p,target_owner)) then raise exception 'site';end if;
   rail_key:=world_match.pair40(k,dst);lvl:=coalesce((c->'railways'->rail_key->>'level')::int,0);
   if lvl>=3 then raise exception 'maxlevel';end if;
   price:=12+lvl*8;steel_need:=6+lvl*3;coal_need:=3+lvl;
   if coalesce((res->>'steel')::int,0)<steel_need or coalesce((res->>'coal')::int,0)<coal_need then raise exception 'stock';end if;
   res:=jsonb_set(jsonb_set(res,'{steel}',to_jsonb((res->>'steel')::int-steel_need),true),'{coal}',to_jsonb((res->>'coal')::int-coal_need),true);
   c:=jsonb_set(c,array['jobs',k],jsonb_build_object('act','rail','owner',p,'kind','rail','n',lvl+1,'from',k,'to',dst,'start',r.elapsed,'due',r.elapsed+8+lvl*4),true);
 elsif act='trainset' then
   if world_match.owner40(r,k)<>p or not exists(select from world_match.front40 where id=k) or c->'jobs' ? k then raise exception 'site';end if;
   hub_data:=c->'hubs'->k;
   if hub_data is null or hub_data->>'owner' is distinct from p then raise exception 'hubrequired';end if;
   if not exists(select from jsonb_each(coalesce(c->'railways','{}'::jsonb)) e
     where e.value->>'owner'=p and (e.value->>'from'=k or e.value->>'to'=k) and coalesce((e.value->>'level')::int,0)>0) then raise exception 'railrequired';end if;
   select count(*) into unit_count from jsonb_each(coalesce(c->'trains','{}'::jsonb)) where value->>'owner'=p and value->>'status'<>'disabled';
   if unit_count>=12 then raise exception 'trainlimit';end if;
   price:=18;steel_need:=6;coal_need:=4;fuel_cost:=2;
   if coalesce((res->>'steel')::int,0)<steel_need or coalesce((res->>'coal')::int,0)<coal_need then raise exception 'stock';end if;
   if coalesce((r.fuel->>p)::int,0)<fuel_cost then raise exception 'fuel';end if;
   res:=jsonb_set(jsonb_set(res,'{steel}',to_jsonb((res->>'steel')::int-steel_need),true),'{coal}',to_jsonb((res->>'coal')::int-coal_need),true);
   r.fuel:=jsonb_set(r.fuel,array[p],to_jsonb((r.fuel->>p)::int-fuel_cost),true);
   c:=jsonb_set(c,array['jobs',k],jsonb_build_object('act','trainset','owner',p,'kind','train','n',1,'start',r.elapsed,'due',r.elapsed+12),true);
 elsif act='dispatch' then
   if n is null or n not between 0 and 30 or a is null or a<1000 or a>12000 or mod(a,1000)<>0 then raise exception 'invalid';end if;
   train_slot:=round(a/1000.0)::int;train_id:=p||':'||train_slot;train_data:=c->'trains'->train_id;
   hub_data:=c->'hubs'->k;dest_hub:=c->'hubs'->dst;
   if train_data is null or train_data->>'owner' is distinct from p or train_data->>'status' is distinct from 'idle'
      or train_data->>'at' is distinct from k or coalesce((train_data->>'due')::numeric,0)>r.elapsed then raise exception 'train';end if;
   if hub_data is null or hub_data->>'owner' is distinct from p or dest_hub is null or dest_hub->>'owner' is distinct from p or dst=k then raise exception 'hubrequired';end if;
   if coalesce((hub_data->>'stock')::int,0)<n or coalesce((dest_hub->>'capacity')::int,0)-coalesce((dest_hub->>'stock')::int,0)<n then raise exception 'stock';end if;
   queue:=array[k];visited:=jsonb_build_object(k,'');head:=1;
   while head<=coalesce(cardinality(queue),0) and not(visited ? dst) loop
    node:=queue[head];head:=head+1;
    for next_node in
     select case when split_part(e.key,'|',1)=node then split_part(e.key,'|',2) else split_part(e.key,'|',1) end
     from jsonb_each(coalesce(c->'railways','{}'::jsonb)) e
     where e.value->>'owner'=p and coalesce((e.value->>'level')::int,0)>0
       and (split_part(e.key,'|',1)=node or split_part(e.key,'|',2)=node)
     order by 1
    loop
     if not(visited ? next_node) and
       (world_match.owner40(r,next_node)=p or world_match.allied_v6(r.teams,p,world_match.owner40(r,next_node))) then
      visited:=visited||jsonb_build_object(next_node,node);queue:=array_append(queue,next_node);
     end if;
    end loop;
   end loop;
   if not(visited ? dst) then raise exception 'railroute';end if;
   route_keys:=array[dst];node:=dst;
   while node<>k loop node:=visited->>node;if node is null then raise exception 'railroute';end if;route_keys:=array_prepend(node,route_keys);end loop;
   min_level:=3;
   for j in 1..cardinality(route_keys)-1 loop
    rail_key:=world_match.pair40(route_keys[idx],route_keys[idx+1]);
    min_level:=least(min_level,coalesce((c->'railways'->rail_key->>'level')::int,1));
   end loop;
   travel:=greatest(1,ceil((cardinality(route_keys)-1)*4.0/greatest(1,min_level))::int);
   fuel_cost:=greatest(1,ceil((cardinality(route_keys)-1)/2.0)::int);
   if coalesce((train_data->>'fuel')::int,0)<fuel_cost or coalesce((r.fuel->>p)::int,0)<fuel_cost then raise exception 'fuel';end if;
   if n>0 then hub_data:=jsonb_set(hub_data,'{stock}',to_jsonb((hub_data->>'stock')::int-n),true);c:=jsonb_set(c,array['hubs',k],hub_data,true);end if;
   train_data:=train_data||jsonb_build_object('status','moving','from',k,'to',dst,'route',to_jsonb(route_keys),
    'start',r.elapsed,'due',r.elapsed+travel,'cargo',n,'fuel',greatest(0,(train_data->>'fuel')::int-fuel_cost));
   c:=jsonb_set(c,array['trains',train_id],train_data,true);
   r.fuel:=jsonb_set(r.fuel,array[p],to_jsonb((r.fuel->>p)::int-fuel_cost),true);
 elsif act='template' then
   if length(trim(dst)) not between 1 and 25 or n not between 1 and 30 or least(a,b)<0 or greatest(a,b)>6 or n<=a+b then raise exception 'formation';end if;
   c:=jsonb_set(c,array['templates',p],jsonb_build_array(dst,n,a,b));
 elsif act='construct' or act='train' then
   if world_match.owner40(r,k)<>p or not exists(select from world_match.front40 where id=k) or c->'jobs' ? k then raise exception 'site';end if;
   if act='train' then
     if dst not in ('rifle','tank','at','guns','mechanized','aa') or n not between 1 and 8 then raise exception 'invalid';end if;
     cost:=case dst when 'rifle' then 1 when 'tank' then 4 else 2 end;
     price:=(cost+1)*n;step:=6+cost*n;
     fuel_cost:=case dst when 'tank' then 2 when 'mechanized' then 1 else 0 end*n;
     aluminum_cost:=case dst when 'aa' then 1 else 0 end*n;
     if coalesce((res->>'manpower')::int,0)<n or coalesce((res->>'steel')::int,0)<cost*n
       or coalesce((res->>'aluminum')::int,0)<aluminum_cost then raise exception 'stock';end if;
     if coalesce((r.fuel->>p)::int,0)<fuel_cost then raise exception 'fuel';end if;
     res:=res||jsonb_build_object('manpower',(res->>'manpower')::int-n,'steel',(res->>'steel')::int-cost*n,
       'aluminum',(res->>'aluminum')::int-aluminum_cost);
     if fuel_cost>0 then r.fuel:=jsonb_set(r.fuel,array[p],to_jsonb((r.fuel->>p)::int-fuel_cost),true);end if;
     if (select count(*) from jsonb_each(r.field) where value->>'owner'=p)+n+
       (select coalesce(sum((value->>'n')::int),0) from jsonb_each(c->'jobs') where value->>'owner'=p and value->>'act'='train')>48 then raise exception 'fieldlimit';end if;
   else
     price:=('{"factory":18,"power":12,"farm":10,"city":20,"road":9,"fort":14,"security":8,"tax":8,"industry":22,"airbase":18,"dockyard":24,"hub":24}'::jsonb->>dst)::int;
     if price is null or (dst='dockyard' and not exists(select from world_match.front40 where id=k and beach)) then raise exception 'site';end if;
     lvl:=coalesce((c->'cities'->k->>dst)::int,0);
     if lvl>=3 then raise exception 'maxlevel';end if;
     price:=price+lvl*5;step:=price;
     steel_need:=case when dst='hub' then 8+lvl*2 else 4 end;
     coal_need:=case when dst='hub' then 4+lvl else 2 end;
     if coalesce((res->>'steel')::int,0)<steel_need or coalesce((res->>'coal')::int,0)<coal_need then raise exception 'stock';end if;
     res:=res||jsonb_build_object('steel',(res->>'steel')::int-steel_need,'coal',(res->>'coal')::int-coal_need);
   end if;
   c:=jsonb_set(c,array['jobs',k],jsonb_build_object('act',act,'owner',p,'kind',dst,'n',n,'start',r.elapsed,'due',r.elapsed+greatest(3,step-coalesce((c->'cities'->k->>'road')::int,0)*2)));
 else raise exception 'invalid';end if;
 if cash<price then raise exception 'cash';end if;
 r.money:=jsonb_set(r.money,array[p],to_jsonb(least(500,cash-price)));
 r.campaign:=jsonb_set(c,array['stocks',p],res);
 return r;
end $function$
;
CREATE OR REPLACE FUNCTION world_match.tick40(r world_match.field_rooms, until_time numeric, days integer, sites jsonb)
 RETURNS world_match.field_rooms
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare c jsonb:=r.campaign; k text; v jsonb; p text; t text; z jsonb; j int; n int; pos jsonb; income int; steel int; fuel int; food int; metal int; stress int; policy text; extra int; supply int; delivered int; demand int;
 unit_id text; unit_data jsonb; hub_key text; hub_data jsonb; unit_place text;
 train_route text[]; route_ok boolean; train_from text; train_to text;
begin
 for k,v in select key,value from jsonb_each(c->'jobs') where (value->>'due')::numeric<=until_time loop
  p:=v->>'owner'; t:=v->>'kind';
  c:=jsonb_set(c,'{jobs}',(c->'jobs')-k);
  if world_match.owner40(r,k)<>p then continue;end if;
  if v->>'act'='train' then
   pos:=sites->split_part(k,':',1)->(split_part(k,':',2)::int);
   for j in 1..(v->>'n')::int loop
    r.field:=r.field||jsonb_build_object(gen_random_uuid()::text,jsonb_build_object('owner',p,'kind',case t when 'tank' then 'tank' when 'at' then 'at' else 'rifle' end,
      'class',t,'area',split_part(k,':',1),'site',split_part(k,':',2)::int,'x',pos->1,'y',pos->2,'hp',100,'supply',100,'start',v->'due','due',v->'due'));
   end loop;
  elsif v->>'act'='rail' then
   unit_place:=v->>'to';
   if unit_place is not null and exists(select from world_match.front40 where id=k and edges ? unit_place)
      and (world_match.owner40(r,unit_place)=p or world_match.allied_v6(r.teams,p,world_match.owner40(r,unit_place))) then
    c:=jsonb_set(c,'{railways}',coalesce(c->'railways','{}'::jsonb)||
     jsonb_build_object(world_match.pair40(k,unit_place),jsonb_build_object('owner',p,'from',k,'to',unit_place,
      'level',(v->>'n')::int,'hp',100,'completed',until_time)),true);
   end if;
  elsif v->>'act'='trainset' then
   n:=1;while coalesce(c->'trains','{}'::jsonb) ? (p||':'||n) loop n:=n+1;end loop;
   if n<=12 and coalesce(c->'hubs'->k->>'owner','')=p then
    c:=jsonb_set(c,'{trains}',coalesce(c->'trains','{}'::jsonb)||
     jsonb_build_object(p||':'||n,jsonb_build_object('id',p||':'||n,'owner',p,'slot',n,'home',k,'at',k,
      'status','idle','capacity',30,'hp',100,'fuel',100,'cargo',0,'route','[]'::jsonb,'ready',until_time)),true);
   end if;
  else
   z:=coalesce(c->'cities'->k,'{}');n:=coalesce((z->>t)::int,0);
   c:=jsonb_set(c,array['cities',k],z||jsonb_build_object(t,n+1));
   if t='hub' then
    hub_data:=coalesce(c->'hubs'->k,'{}'::jsonb);
    hub_data:=hub_data||jsonb_build_object('owner',p,'level',n+1,'stock',coalesce((hub_data->>'stock')::int,0),'capacity',(n+1)*30);
    c:=jsonb_set(c,array['hubs',k],hub_data,true);
   end if;
  end if;
 end loop;
 for unit_id,unit_data in select key,value from jsonb_each(coalesce(c->'trains','{}'::jsonb))
   where value->>'status'='moving' and coalesce((value->>'due')::numeric,0)<=until_time order by (value->>'due')::numeric,key
 loop
   p:=unit_data->>'owner';train_from:=unit_data->>'from';train_to:=unit_data->>'to';
   hub_data:=c->'hubs'->train_to;route_ok:=true;
   select array_agg(value order by ordinality) into train_route
    from jsonb_array_elements_text(coalesce(unit_data->'route','[]'::jsonb)) with ordinality;
   if coalesce(cardinality(train_route),0)>1 then
    select coalesce(bool_and(
      coalesce(c->'railways'->world_match.pair40(train_route[s],train_route[s+1])->>'owner','')=p
      and (world_match.owner40(r,train_route[s])=p or world_match.allied_v6(r.teams,p,world_match.owner40(r,train_route[s])))
      and (world_match.owner40(r,train_route[s+1])=p or world_match.allied_v6(r.teams,p,world_match.owner40(r,train_route[s+1])))
    ),false) into route_ok from generate_subscripts(train_route,1) s where s<cardinality(train_route);
   else route_ok:=false;end if;
   if route_ok and hub_data is not null and hub_data->>'owner'=p and world_match.owner40(r,train_to)=p then
    hub_data:=jsonb_set(hub_data,'{stock}',to_jsonb(least(coalesce((hub_data->>'capacity')::int,0),
      coalesce((hub_data->>'stock')::int,0)+coalesce((unit_data->>'cargo')::int,0))),true);
    c:=jsonb_set(c,array['hubs',train_to],hub_data,true);
    unit_data:=unit_data||jsonb_build_object('at',train_to,'status','idle','from',null,'to',null,'route','[]'::jsonb,
      'start',until_time,'due',until_time,'cargo',0,'lastDelivery',until_time);
   else
    hub_data:=c->'hubs'->train_from;
    if hub_data is not null and hub_data->>'owner'=p and world_match.owner40(r,train_from)=p then
     hub_data:=jsonb_set(hub_data,'{stock}',to_jsonb(least(coalesce((hub_data->>'capacity')::int,0),
       coalesce((hub_data->>'stock')::int,0)+coalesce((unit_data->>'cargo')::int,0))),true);
     c:=jsonb_set(c,array['hubs',train_from],hub_data,true);
     unit_data:=unit_data||jsonb_build_object('at',train_from,'status','idle','from',null,'to',null,'route','[]'::jsonb,
      'start',until_time,'due',until_time,'cargo',0,'lastDelivery',until_time,'result','مسیر قطع شد؛ محموله بازگشت');
    else unit_data:=unit_data||jsonb_build_object('status','disabled','hp',0,'cargo',0,'result','مسیر قطع شد');end if;
   end if;
   c:=jsonb_set(c,array['trains',unit_id],unit_data,true);
 end loop;
 if days>0 then
  foreach p in array r.players loop
   if c->'subjects' ? p then continue;end if;
   income:=0;steel:=2;food:=2;fuel:=case when c->'leaders'->p->>1='2' then 4 else 0 end;metal:=1;supply:=4;
   for k,v in select key,value from jsonb_each(c->'cities') where world_match.owner40(r,key)=p loop
    income:=income+coalesce((v->>'factory')::int,0)*4+coalesce((v->>'city')::int,0)*2+coalesce((v->>'tax')::int,0)*3;
    steel:=steel+coalesce((v->>'industry')::int,0)*4;
    metal:=metal+coalesce((v->>'industry')::int,0);
    fuel:=fuel+coalesce((v->>'power')::int,0)*4;
    food:=food+coalesce((v->>'farm')::int,0)*3;
    supply:=supply+coalesce((v->>'farm')::int,0)*2+coalesce((v->>'industry')::int,0);
   end loop;
   for k in select key from jsonb_each(r.board) where value->>0=p loop
    policy:=coalesce(c->'policy'->>k,'integrate');
    select coalesce(sum(coalesce((value->>'tax')::int,0)-2*coalesce((value->>'security')::int,0)),0)
      into extra from jsonb_each(c->'cities') where split_part(key,':',1)=k and world_match.owner40(r,key)=p;
    stress:=greatest(0,least(100,coalesce((c->'unrest'->>k)::int,0)+days*(extra+case policy when 'extract' then 6 when 'autonomy' then -5 else -1 end)));
    c:=jsonb_set(c,array['unrest',k],to_jsonb(stress));
    income:=income+case when stress>=60 then -4 when policy='extract' then 5 when policy='autonomy' then 0 else 2 end;
   end loop;
   income:=income+3*(select count(*) from jsonb_object_keys(c->'trade') q where p=any(string_to_array(q,'|')));
   z:=c->'stocks'->p;
   c:=jsonb_set(c,array['stocks',p],jsonb_build_object('steel',least(500,(z->>'steel')::int+days*steel),'coal',least(500,(z->>'coal')::int+days*2),
    'aluminum',least(500,(z->>'aluminum')::int+days*metal),'manpower',least(500,(z->>'manpower')::int+days*food),
    'supply',least(500,coalesce((z->>'supply')::int,60)+days*supply)));
   r.money:=jsonb_set(r.money,array[p],to_jsonb(greatest(0,least(500,(r.money->>p)::int+days*income))));
   r.fuel:=jsonb_set(r.fuel,array[p],to_jsonb(least(80,(r.fuel->>p)::int+days*fuel)));
   for hub_key,hub_data in select key,value from jsonb_each(coalesce(c->'hubs','{}'::jsonb))
    where value->>'owner'=p and split_part(key,':',2)='0'
   loop
    z:=c->'stocks'->p;
    delivered:=least(greatest(0,coalesce((hub_data->>'capacity')::int,0)-coalesce((hub_data->>'stock')::int,0)),coalesce((z->>'supply')::int,0));
    if delivered>0 then
     hub_data:=jsonb_set(hub_data,'{stock}',to_jsonb(coalesce((hub_data->>'stock')::int,0)+delivered),true);
     c:=jsonb_set(c,array['hubs',hub_key],hub_data,true);
     z:=jsonb_set(z,'{supply}',to_jsonb(greatest(0,(z->>'supply')::int-delivered)),true);
     c:=jsonb_set(c,array['stocks',p],z,true);
    end if;
   end loop;
   for unit_id,unit_data in select key,value from jsonb_each(coalesce(r.field,'{}'::jsonb))
    where value->>'owner'=p and coalesce((value->>'due')::numeric,0)<=until_time order by key
   loop
    unit_place:=coalesce(unit_data->>'area','')||':'||coalesce(unit_data->>'site','0');
    hub_key:=null;hub_data:=null;
    select key,value into hub_key,hub_data from jsonb_each(coalesce(c->'hubs','{}'::jsonb))
     where value->>'owner'=p and (key=unit_place or exists(
      select from jsonb_each(coalesce(c->'railways','{}'::jsonb)) rail
      where rail.key=world_match.pair40(key,unit_place) and rail.value->>'owner'=p and coalesce((rail.value->>'level')::int,0)>0))
     order by case when key=unit_place then 0 else 1 end,key limit 1;
    demand:=(case when unit_data->>'kind' in ('tank','mechanized') then 2 else 1 end)*days;
    delivered:=0;
    if hub_key is not null and demand>0 then delivered:=least(demand,coalesce((hub_data->>'stock')::int,0));end if;
    if delivered>0 then
     hub_data:=jsonb_set(hub_data,'{stock}',to_jsonb(greatest(0,(hub_data->>'stock')::int-delivered)),true);
     c:=jsonb_set(c,array['hubs',hub_key],hub_data,true);
    end if;
    unit_data:=unit_data||jsonb_build_object('supply',greatest(0,least(100,coalesce((unit_data->>'supply')::int,100)+delivered*15-(demand-delivered)*12)));
    r.field:=jsonb_set(r.field,array[unit_id],unit_data,true);
   end loop;
  end loop;
 end if;
 r.campaign:=c;return r;
end $function$
;
CREATE OR REPLACE FUNCTION public.world_field_v8(action text, pin text, ticket text, nation text DEFAULT ''::text, origin text DEFAULT ''::text, destination text DEFAULT ''::text, amount integer DEFAULT 0, expected integer DEFAULT '-1'::integer, city integer DEFAULT 0, base integer DEFAULT 0, tanks integer DEFAULT 0, guns integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v40 jsonb; extra int; from_key text; to_key text; edge jsonb; role40 text; loc int; bonus int; tech int;
 wing_id text; guard_id text; squad jsonb; result_text text; guard_hp int; blocked boolean;
 r world_match.field_rooms;
 me text; ident text; p text; src text; dst text; defender text; loss int; sent int;
 obj jsonb; total int; cell jsonb; stamp timestamptz; until_time numeric; event_time numeric; add_days int; oid text; travel int; held int;
 idx int; kind text; place text; support boolean; dx numeric; dy numeric; cost int;
 hp numeric; defender_hp numeric; damage int; defense_damage int; garrison_hp numeric; sent_hp numeric;
  attacker_losses int; defender_losses int; defense_skill int; logistics_bonus int;
  commander_ids jsonb; defender_commanders jsonb; commander_id text; commander_data jsonb; defender_before text; roster_survivors jsonb;
 next_naval numeric; enemy_power int; friendly_power int; ship_hp int; fleet_snapshot jsonb; stock jsonb; steel_cost int; coal_cost int; aluminum_cost int; fuel_cost int;
 coasts constant jsonb:=$ports${"Zimbabwe":["Afghanistan"],"Zambia":["Afghanistan"],"Yemen":["Afghanistan",743.119,250.204],"Vietnam":["Afghanistan",955.582,230.13],"Venezuela":["Americas",376.25,264.25],"Vatican":["Afghanistan"],"Vanuatu":["Vanuatu",1160.8356,359.3577],"Uzbekistan":["Afghanistan"],"Uruguay":["Americas",412.1841,416.3564],"Micronesia":["Micronesia",1127.111,276.851],"Marshall Is.":["Marshall Is.",1171.224,276.348],"N. Mariana Is.":["N. Mariana Is.",1085.8309,249.1422],"U.S. Virgin Is.":["U.S. Virgin Is.",383.7598,238.7749],"Guam":["Guam",1082.6308,254.7634],"American Samoa":["American Samoa",30.9403,347.5586],"Puerto Rico":["Puerto Rico",379.696,238.439],"United States of America":["Americas",345.0675,170.3069],"S. Geo. and the Is.":["S. Geo. and the Is.",478.1528,480.3629],"Br. Indian Ocean Ter.":["Br. Indian Ocean Ter.",841.244,324.209],"Saint Helena":["Saint Helena",580.974,353.021],"Pitcairn Is.":["Pitcairn Is.",171.8697,381.2139],"Anguilla":["Anguilla",389.992,239.261],"Falkland Is.":["Falkland Is.",407.2,472.366],"Cayman Is.":["Cayman Is.",328.647,235.737],"Bermuda":["Bermuda",384.2878,192.4178],"British Virgin Is.":["British Virgin Is.",384.496,238.526],"Turks and Caicos Is.":["Turks and Caicos Is.",361.216,227.375],"Montserrat":["Montserrat",392.596,244.336],"Jersey":["Jersey",593.034,136.044],"Guernsey":["Guernsey",591.51,135.24],"Isle of Man":["Isle of Man",585.294,119.384],"United Kingdom":["Ireland",602.698,130.2457],"United Arab Emirates":["Afghanistan",781.424,218.429],"Ukraine":["Afghanistan",706.3191,144.5272],"Uganda":["Afghanistan"],"Turkmenistan":["Afghanistan"],"Turkey":["Afghanistan",706.951,161.366],"Tunisia":["Afghanistan",634.7103,177.0634],"Trinidad and Tobago":["Trinidad and Tobago",394.4919,264.771],"Tonga":["Tonga",15.9562,370.3581],"Togo":["Afghanistan",604.374,280.0131],"Timor-Leste":["Indies",1017.934,328.584],"Thailand":["Afghanistan",935.3374,255.275],"Tanzania":["Afghanistan",729.8433,320.2339],"Tajikistan":["Afghanistan"],"Taiwan":["Taiwan",1004.554,216.137],"Syria":["Afghanistan",719.923,184.571],"Switzerland":["Afghanistan"],"Sweden":["Afghanistan",660.3866,102.134],"eSwatini":["Afghanistan"],"Suriname":["Americas",416.176,280.022],"S. Sudan":["Afghanistan"],"Sudan":["Afghanistan",725.4032,237.2645],"Sri Lanka":["Sri Lanka",866.1927,277.7331],"Spain":["Afghanistan",589.854,155.429],"South Korea":["Afghanistan",1022.326,175.295],"South Africa":["Afghanistan",704.955,397.9259],"Somalia":["Afghanistan",752.25,296.25],"Somaliland":["Afghanistan",747.5955,264.5927],"Solomon Is.":["Solomon Is.",1133.6513,330.6118],"Slovakia":["Afghanistan"],"Slovenia":["Afghanistan",645.738,148.04],"Singapore":["Singapore",946.06,295.84],"Sierra Leone":["Afghanistan",555.7616,271.4036],"Seychelles":["Seychelles",784.8558,315.6937],"Serbia":["Afghanistan"],"Senegal":["Afghanistan",542.2774,251.1989],"Saudi Arabia":["Afghanistan",766.94,213.464],"São Tomé and Principe":["São Tomé and Principe",622.4942,298.6878],"San Marino":["Afghanistan"],"Samoa":["Samoa",27.144,346.025],"St. Vin. and Gren.":["St. Vin. and Gren.",395.992,256.193],"Saint Lucia":["Saint Lucia",396.676,253.299],"St. Kitts and Nevis":["St. Kitts and Nevis",391.2519,242.4008],"Rwanda":["Afghanistan"],"Russia":["Afghanistan",724.807,87.291],"Romania":["Afghanistan",695.479,152.345],"Qatar":["Afghanistan",771.872,215.721],"Portugal":["Afghanistan",569.55,170.857],"Poland":["Afghanistan",664.6866,118.2129],"Philippines":["Philippines",1002.638,251.1815],"Peru":["Americas",343.119,340.354],"Paraguay":["Americas"],"Papua New Guinea":["Indies",1090.211,331.42],"Panama":["Americas",335.1994,270.4824],"Palau":["Palau",1048.8345,274.7935],"Pakistan":["Afghanistan",821.432,214.749],"Oman":["Afghanistan",794.648,221.27],"Norway":["Afghanistan",635.3224,101.2857],"North Korea":["Afghanistan",1018.0102,171.0476],"Nigeria":["Afghanistan",617.6862,281.2954],"Niger":["Afghanistan"],"Nicaragua":["Americas",311.151,260.064],"New Zealand":["New Zealand",1182.528,437.75],"Niue":["Niue",33.504,363.576],"Cook Is.":["Cook Is.",67.441,370.63],"Netherlands":["Afghanistan",615.21,125.194],"Aruba":["Aruba",366.4637,258.3975],"Curaçao":["Curaçao",370.576,259.474],"Nepal":["Afghanistan"],"Nauru":["Nauru",1156.392,301.821],"Namibia":["Afghanistan",648.414,375.676],"Mozambique":["Afghanistan",709.1311,386.6823],"Morocco":["Afghanistan",577.0018,186.27],"W. Sahara":["Afghanistan",543.317,228.596],"Montenegro":["Afghanistan",664.7627,160.7068],"Mongolia":["Afghanistan"],"Moldova":["Afghanistan"],"Monaco":["Afghanistan",624.798,154.168],"Mexico":["Americas",276.051,230.945],"Mauritius":["Mauritius",791.6879,366.6315],"Mauritania":["Afghanistan",546.509,239.255],"Malta":["Malta",648.462,180.381],"Mali":["Afghanistan"],"Maldives":["Maldives",845.036,286.116],"Malaysia":["Afghanistan",937.845,289.964],"Malawi":["Afghanistan"],"Madagascar":["Madagascar",763.064,365.104],"Macedonia":["Afghanistan"],"Luxembourg":["Afghanistan"],"Lithuania":["Afghanistan",670.1107,115.0012],"Liechtenstein":["Afghanistan"],"Libya":["Afghanistan",643.794,190.34],"Liberia":["Afghanistan",560.8856,276.8709],"Lesotho":["Afghanistan"],"Lebanon":["Afghanistan",718.375,187.065],"Latvia":["Afghanistan",680.179,109.778],"Laos":["Afghanistan"],"Kyrgyzstan":["Afghanistan"],"Kuwait":["Afghanistan",759.992,202.047],"Kosovo":["Afghanistan"],"Kiribati":["Kiribati",1176.708,295.536],"Kenya":["Afghanistan",734.5713,308.9615],"Kazakhstan":["Afghanistan"],"Jordan":["Afghanistan",716.575,201.486],"Japan":["Japan",1065.959,181.296],"Jamaica":["Jamaica",344.019,240.077],"Italy":["Afghanistan",640.686,160.626],"Israel":["Afghanistan",715.591,193.679],"Palestine":["Afghanistan",714.4431,194.6919],"Ireland":["Ireland",579.498,122.11],"Iraq":["Afghanistan",761.1556,200.4358],"Iran":["Afghanistan",766.9037,199.8386],"Indonesia":["Indies",956.0856,319.8265],"India":["Afghanistan",842.696,225.888],"Iceland":["Iceland",526.877,86.157],"Hungary":["Afghanistan"],"Honduras":["Americas",308.367,255.493],"Haiti":["Dominican Rep.",358.3396,237.9184],"Guyana":["Americas",406.096,277.233],"Guinea-Bissau":["Afghanistan",547.8335,260.7411],"Guinea":["Afghanistan",554.358,268.212],"Guatemala":["Americas",297.907,253.664],"Grenada":["Grenada",394.0759,259.821],"Greece":["Afghanistan",678.7228,173.6574],"Ghana":["Afghanistan",600.87,281.3093],"Germany":["Afghanistan",646.5865,119.5751],"Georgia":["Afghanistan",739.207,160.383],"Gambia":["Afghanistan",544.6694,255.2495],"Gabon":["Afghanistan",631.566,298.794],"France":["Afghanistan",604.186,133.0407],"St. Pierre and Miquelon":["St. Pierre and Miquelon",412.756,144.157],"Wallis and Futuna Is.":["Wallis and Futuna Is.",12.684,344.341],"St-Martin":["Sint Maarten",389.4639,239.9287],"St-Barthélemy":["St-Barthélemy",390.1639,240.3025],"Fr. Polynesia":["Fr. Polynesia",101.229,358.2929],"New Caledonia":["New Caledonia",1154.892,374.189],"Fr. S. Antarctic Lands":["Fr. S. Antarctic Lands",834.128,464.571],"Åland":["Åland",666.775,99.686],"Finland":["Afghanistan",683.191,99.478],"Fiji":["Fiji",1194.744,360.417],"Ethiopia":["Afghanistan"],"Estonia":["Afghanistan",684.5269,101.2024],"Eritrea":["Afghanistan",732.1833,248.2245],"Eq. Guinea":["Afghanistan",632.694,293.575],"El Salvador":["Americas",302.403,255.076],"Egypt":["Afghanistan",708.3631,201.2309],"Ecuador":["Americas",336.999,295.982],"Dominican Rep.":["Dominican Rep.",367.012,238.607],"Dominica":["Dominica",395.416,249.243],"Djibouti":["Afghanistan",743.96,261.48],"Greenland":["Greenland",427.636,85.983],"Faeroe Is.":["Faeroe Is.",577.302,93.408],"Denmark":["Afghanistan",641.84,114.52],"Czechia":["Afghanistan"],"N. Cyprus":["Cyprus",711.5351,181.7159],"Cyprus":["Cyprus",712.25,184.25],"Cuba":["Cuba",325.503,222.821],"Croatia":["Afghanistan",649.5185,150.2295],"Côte d'Ivoire":["Afghanistan",582.3898,283.1321],"Costa Rica":["Americas",319.263,268.461],"Dem. Rep. Congo":["Afghanistan",643.566,319.551],"Congo":["Afghanistan",640.062,316.681],"Comoros":["Comoros",744.091,339.174],"Colombia":["Americas",343.071,286.955],"China":["Afghanistan",992.614,169.555],"Macao":["Afghanistan",978.49,225.928],"Hong Kong":["Afghanistan",980.3898,225.6796],"Chile":["Americas",361.1196,411.6727],"Chad":["Afghanistan"],"Central African Rep.":["Afghanistan"],"Cabo Verde":["Cabo Verde",521.645,250.279],"Canada":["Americas",361.9636,144.1453],"Cameroon":["Afghanistan",633.054,289.2],"Cambodia":["Afghanistan",947.0415,264.8612],"Myanmar":["Afghanistan",913.1011,237.4983],"Burundi":["Afghanistan"],"Burkina Faso":["Afghanistan"],"Bulgaria":["Afghanistan",692.1149,158.4384],"Brunei":["Indies",983.8138,283.257],"Brazil":["Americas",451.205,376.851],"Botswana":["Afghanistan"],"Bosnia and Herz.":["Afghanistan",658.6106,157.3331],"Bolivia":["Americas"],"Bhutan":["Afghanistan"],"Benin":["Afghanistan",609.018,278.767],"Belize":["Americas",306.4031,242.3915],"Belgium":["Afghanistan",611.166,128.741],"Belarus":["Afghanistan"],"Barbados":["Barbados",401.296,256.326],"Bangladesh":["Afghanistan",901.965,222.9448],"Bahrain":["Bahrain",768.62,212.532],"Bahamas":["Bahamas",342.2994,216.6871],"Azerbaijan":["Afghanistan"],"Austria":["Afghanistan"],"Australia":["Australia",1100.651,419.447],"Indian Ocean Ter.":["Indian Ocean Ter.",952.414,334.978],"Heard I. and McDonald Is.":["Heard I. and McDonald Is.",845.7885,477.2844],"Norfolk Island":["Norfolk Island",1159.968,396.861],"Ashmore and Cartier Is.":["Ashmore and Cartier Is.",1011.982,341.454],"Armenia":["Afghanistan"],"Argentina":["Americas",405.7241,415.11],"Antigua and Barb.":["Antigua and Barb.",393.7959,242.7885],"Angola":["Afghanistan",643.638,329.666],"Andorra":["Afghanistan"],"Algeria":["Afghanistan",609.906,177.384],"Albania":["Afghanistan",664.7627,160.7068],"Afghanistan":["Afghanistan"],"Siachen Glacier":["Afghanistan"],"Antarctica":["Antarctica"],"Sint Maarten":["Sint Maarten",389.92,239.938]}$ports$::jsonb;
 regions constant jsonb:=$ports${"Yemen":3,"Vietnam":18,"Venezuela":28,"Vanuatu":21,"Uruguay":34,"Micronesia":20,"Marshall Is.":20,"N. Mariana Is.":20,"U.S. Virgin Is.":28,"Guam":20,"American Samoa":23,"Puerto Rico":28,"United States of America":30,"S. Geo. and the Is.":34,"Br. Indian Ocean Ter.":15,"Saint Helena":12,"Pitcairn Is.":26,"Anguilla":28,"Falkland Is.":34,"Cayman Is.":28,"Bermuda":30,"British Virgin Is.":28,"Turks and Caicos Is.":28,"Montserrat":28,"Jersey":9,"Guernsey":9,"Isle of Man":9,"United Kingdom":9,"United Arab Emirates":0,"Ukraine":6,"Turkey":6,"Tunisia":5,"Trinidad and Tobago":28,"Tonga":23,"Togo":12,"Timor-Leste":33,"Thailand":17,"Tanzania":14,"Taiwan":41,"Syria":4,"Sweden":8,"Suriname":28,"Sudan":3,"Sri Lanka":16,"Spain":9,"South Korea":41,"South Africa":14,"Somalia":3,"Somaliland":3,"Solomon Is.":21,"Slovenia":39,"Singapore":17,"Sierra Leone":12,"Seychelles":14,"Senegal":11,"Saudi Arabia":3,"São Tomé and Principe":12,"Samoa":23,"St. Vin. and Gren.":28,"Saint Lucia":28,"St. Kitts and Nevis":28,"Russia":8,"Romania":6,"Qatar":0,"Portugal":11,"Poland":8,"Philippines":18,"Peru":26,"Papua New Guinea":37,"Panama":28,"Palau":37,"Pakistan":1,"Oman":1,"Norway":7,"North Korea":41,"Nigeria":12,"Nicaragua":29,"New Zealand":36,"Niue":23,"Cook Is.":23,"Netherlands":7,"Aruba":28,"Curaçao":28,"Nauru":21,"Namibia":13,"Mozambique":14,"Morocco":11,"W. Sahara":11,"Montenegro":39,"Monaco":5,"Mexico":29,"Mauritius":14,"Mauritania":11,"Malta":39,"Maldives":2,"Malaysia":17,"Madagascar":14,"Lithuania":8,"Libya":5,"Liberia":12,"Lebanon":4,"Latvia":8,"Kuwait":0,"Kiribati":20,"Kenya":14,"Jordan":4,"Japan":19,"Jamaica":28,"Italy":39,"Israel":4,"Palestine":4,"Ireland":9,"Iraq":0,"Iran":0,"Indonesia":33,"India":2,"Iceland":10,"Honduras":29,"Haiti":28,"Guyana":28,"Guinea-Bissau":11,"Guinea":12,"Guatemala":29,"Grenada":28,"Greece":4,"Ghana":12,"Germany":7,"Georgia":6,"Gambia":11,"Gabon":12,"France":9,"St. Pierre and Miquelon":30,"Wallis and Futuna Is.":23,"St-Martin":28,"St-Barthélemy":28,"Fr. Polynesia":23,"New Caledonia":21,"Fr. S. Antarctic Lands":15,"Åland":8,"Finland":8,"Fiji":21,"Estonia":8,"Eritrea":3,"Eq. Guinea":12,"El Salvador":29,"Egypt":4,"Ecuador":28,"Dominican Rep.":28,"Dominica":28,"Djibouti":3,"Greenland":10,"Faeroe Is.":31,"Denmark":8,"N. Cyprus":4,"Cyprus":4,"Cuba":29,"Croatia":39,"Côte d'Ivoire":12,"Costa Rica":28,"Dem. Rep. Congo":12,"Congo":12,"Comoros":14,"Colombia":28,"China":41,"Macao":18,"Hong Kong":18,"Chile":34,"Cabo Verde":11,"Canada":30,"Cameroon":12,"Cambodia":17,"Myanmar":16,"Bulgaria":6,"Brunei":18,"Brazil":27,"Bosnia and Herz.":39,"Benin":12,"Belize":29,"Belgium":7,"Barbados":28,"Bangladesh":16,"Bahrain":0,"Bahamas":28,"Australia":36,"Indian Ocean Ter.":33,"Heard I. and McDonald Is.":15,"Norfolk Island":36,"Ashmore and Cartier Is.":33,"Argentina":34,"Antigua and Barb.":28,"Angola":12,"Algeria":5,"Albania":39,"Sint Maarten":28}$ports$;
 waters constant jsonb:=$seas$[["خلیج فارس",773.33,211.67],["دریای عمان",796.67,220.0],["دریای عرب",816.67,250.0],["دریای سرخ",726.67,233.33],["مدیترانه شرقی",700.0,186.67],["مدیترانه غربی",620.0,173.33],["دریای سیاه",713.33,156.67],["دریای شمال",610.0,113.33],["بالتیک",663.33,110.0],["مانش",593.33,133.33],["اطلس شمالی",493.33,143.33],["اطلس شرقی",546.67,193.33],["خلیج گینه",606.67,306.67],["دماغه امید",663.33,423.33],["موزامبیک",740.0,360.0],["اقیانوس هند",850.0,360.0],["بنگال",893.33,256.67],["مالاکا",930.0,283.33],["دریای چین",980.0,250.0],["دریای ژاپن",1050.0,170.0],["اقیانوس آرام غربی",1120.0,226.67],["دریای مرجان",1113.33,360.0],["جنوب استرالیا",1040.0,426.67],["آرام مرکزی",66.67,286.67],["آرام شمالی",120.0,153.33],["ساحل کالیفرنیا",196.67,196.67],["آرام جنوبی",283.33,386.67],["اطلس جنوبی",500.0,393.33],["کارائیب",353.33,250.0],["خلیج مکزیک",300.0,220.0],["اطلس غربی",380.0,176.67],["نروژ",606.67,73.33],["برینگ",16.67,110.0],["دریای جاوه",970.0,316.67],["آرژانتین",406.67,443.33],["شمال کانادا",316.67,100.0],["تاسمان",1136.67,433.33],["گینه نو",1083.33,313.33],["خزر",770.0,163.33],["آدریاتیک",653.33,156.67],["آلاسکا",106.67,113.33],["دریای زرد",1010.0,183.33]]$seas$;
 ids text[]; uid text; u jsonb; types jsonb; arm int; ax numeric; ay numeric;
 boat jsonb; ship_id text; pays int; nowday numeric; 
 cutoff boolean; boost integer; trapped integer; gate numeric; count_outside int; old_owner text;
 sites constant jsonb:=$cities${"Zimbabwe":[["Harare",703.511,359.426],["Bulawayo",695.278,367.167],["Mutare",708.903,363.236],["Gweru",699.389,364.833],["Kwekwe",699.383,363.094]],"Zambia":[["Lusaka",694.29,351.356],["Kitwe",694.044,342.675],["Ndola",695.455,343.196],["Chipata",708.833,345.444],["Solwezi",687.965,340.563]],"Yemen":[["Sanaa",747.355,248.818],["Aden",750.128,257.401],["Taiz",746.736,254.735],["Ibb",747.278,253.444],["Al Ḩudaydah",743.182,250.674]],"Vietnam":[["Hanoi",952.804,229.918],["Ho Chi Minh City",955.432,263.923],["Haiphong",955.611,230.451],["Cần Thơ",952.628,266.543],["Huế",958.652,245.127]],"Venezuela":[["Caracas",377.069,265.04],["Maracaibo",361.297,264.526],["Valencia",373.332,266.128],["Barquisimeto",368.81,266.451],["Ciudad Guayana",391.197,272.163]],"Vatican":[["Vatican City",641.514,160.324]],"Vanuatu":[["Port-Vila",1161.045,359.122],["Luganville",1157.208,351.733],["Norsup",1157.991,353.551],["Isangel",1164.272,365.139],["Port-Olry",1156.909,350.139]],"Uzbekistan":[["Tashkent",830.721,162.451],["Andijon",841.169,164.055],["Namangan",838.909,163.339],["Samarkand",823.215,167.818],["Nukus",798.686,158.471]],"Uruguay":[["Montevideo",412.706,416.344],["Salto",406.801,404.627],["Maldonado",416.833,416.326],["Rivera",414.831,403.018],["Paysandú",406.398,407.724]],"Micronesia":[["Palikir",1127.204,276.917],["Weno",1106.138,275.178],["Tofol",1143.359,282.251],["Colonia",1060.406,268.279],["Nema",1108.579,276.703]],"Marshall Is.":[["Majuro",1171.268,276.368],["Ebaye",1159.131,270.751],["Laura",1170.123,276.178],["Jabor",1165.478,280.263],["Wotje",1167.456,268.486]],"N. Mariana Is.":[["Saipan",1085.848,249.292],["Songsong",1083.804,252.868]],"U.S. Virgin Is.":[["Charlotte Amalie",383.564,238.86],["Saint Croix",384.177,240.908]],"Guam":[["Hagåtña",1082.496,255.081]],"American Samoa":[["Pago Pago",30.992,347.594],["Ta`ū",34.952,347.445],["Taulaga",29.706,336.851]],"Puerto Rico":[["San Juan",379.648,238.446],["Ponce",377.92,239.966],["Arecibo",377.614,238.425],["Mayagüez",376.201,239.33],["Fajardo",381.159,238.914]],"United States of America":[["Washington",343.212,170.35],["New York City",353.313,164.286],["Los Angeles",205.854,186.493],["Chicago",307.833,160.5],["Houston",282.122,200.789]],"S. Geo. and the Is.":[["Grytviken",478.303,480.937]],"Br. Indian Ocean Ter.":[["Downtown",841.256,324.208]],"Saint Helena":[["Jamestown",580.939,353.083],["Georgetown",551.96,326.429],["Edinburgh of the Seven Seas",558.962,423.559]],"Pitcairn Is.":[["Adamstown",166.328,383.553]],"Anguilla":[["The Valley",389.807,239.276]],"Falkland Is.":[["Stanley",407.143,472.313]],"Cayman Is.":[["George Town",328.752,235.711],["Tibbetts Turn",334.054,234.222],["Little Cayman",332.967,234.463]],"Bermuda":[["Hamilton",384.057,192.35]],"British Virgin Is.":[["Road Town",384.597,238.577]],"Turks and Caicos Is.":[["Cockburn Town",362.86,228.463],["Providenciales",359.16,227.392],["Cockburn Harbour",361.557,228.357],["Bottle Creek Settlements",360.259,227.055]],"Montserrat":[["Plymouth",392.624,244.315]],"Jersey":[["Saint Helier",592.984,136.04]],"Guernsey":[["Saint Peter Port",591.549,135.134],["St Anne",592.641,134.282]],"Isle of Man":[["Douglas",585.056,119.5]],"United Kingdom":[["London",599.581,128.305],["Birmingham",593.667,125.062],["Glasgow",585.808,113.783],["Manchester",592.542,121.73],["Sheffield",595.114,122.057]],"United Arab Emirates":[["Abu Dhabi",781.323,218.496],["Dubai",784.364,216.409],["Al Ain City",785.869,219.361],["Ajman",784.929,215.327],["Ras Al Khaimah",786.477,214.035]],"Ukraine":[["Kyiv",701.746,131.818],["Kharkiv",720.849,133.394],["Lviv",680.077,133.873],["Dnipro",716.802,138.445],["Odesa",702.479,145.048]],"Uganda":[["Kampala",708.607,298.946],["Mbarara",702.162,302.016],["Njeru",710.597,298.528],["Gulu",707.663,290.751],["Hoima",704.508,295.223]],"Turkmenistan":[["Ashgabat",794.611,173.5],["Türkmenabat",811.929,169.756],["Daşoguz",799.889,160.546],["Mary",806.101,174.687],["Türkmenbaşy",776.517,166.593]],"Turkey":[["Ankara",709.514,166.934],["Istanbul",696.499,163.287],["Bursa",696.867,166.015],["İzmir",690.461,171.958],["Gaziantep",724.608,176.469]],"Tunisia":[["Tunis",633.886,177.27],["Sfax",635.868,184.198],["Sousse",635.457,180.582],["Kairouan",633.654,181.073],["Bizerte",632.913,175.752]],"Trinidad and Tobago":[["Port of Spain",394.937,264.444],["Mon Repos",395.18,265.734],["Scarborough",397.549,262.726],["Sangre Grande",396.233,264.71]],"Tonga":[["Nuku‘alofa",15.996,370.456],["Neiafu",20.055,362.171],["Fangale’ounga",18.925,365.843],["'Ohonua",16.811,371.138],["Hihifo",20.68,353.181]],"Togo":[["Lomé",604.072,279.571],["Sokodé",603.778,270.056],["Kara",603.954,268.163],["Atakpamé",603.778,274.889],["Kpalimé",602.111,277]],"Timor-Leste":[["Dili",1018.579,328.529],["Maliana",1017.399,329.972],["Suai",1017.522,331.043],["Lospalos",1023.328,328.406],["Maubara",1017.354,328.707]],"Thailand":[["Bangkok",935.005,254.153],["Chon Buri",936.611,255.459],["Hat Yai",934.922,276.639],["Nong Chok",936.207,253.814],["Lampang",931.643,239.026]],"Tanzania":[["Dodoma",719.132,320.574],["Dar es Salaam",730.898,322.745],["Mwanza",709.667,308.389],["Zanzibar",730.66,320.546],["Arusha",722.278,311.222]],"Tajikistan":[["Dushanbe",829.264,171.548],["Isfara",835.418,166.245],["Istaravshan",830.011,166.953],["Kŭlob",832.615,173.618],["Khujand",832.074,165.725]],"Taiwan":[["Taipei",1005.088,216.49],["Taichung",1002.28,219.51],["Kaohsiung",1001.044,224.613],["Tainan",1000.684,223.358],["Hsinchu",1003.229,217.321]],"Syria":[["Damascus",720.971,188.299],["Aleppo",723.871,179.329],["Homs",722.419,184.253],["Latakia",719.303,181.563],["Ar Raqqah",730.026,180.157]],"Switzerland":[["Bern",624.825,143.506],["Zürich",628.5,142.111],["Geneva",620.486,145.993],["Basel",625.244,141.472],["Lausanne",622.109,144.947]],"Sweden":[["Stockholm",660.229,102.235],["Gothenburg",639.889,107.643],["Malmö",643.336,114.647],["Uppsala",658.796,100.471],["Linköping",652.072,105.297]],"eSwatini":[["Mbabane",703.778,387.722],["Nhlangano",703.994,390.374],["Mhlume",706.047,386.754],["Hluti",705.289,390.737],["Big Bend",706.458,389.302]],"Suriname":[["Paramaribo",416.111,280.445],["Brokopondo",416.732,283.147],["Nieuw Nickerie",410.09,280.247],["Moengo",418.663,281.286],["Albina",419.816,281.674]],"S. Sudan":[["Juba",705.275,283.828],["Winejok",691.903,269.959],["Yei",702.255,286.352],["Malakal",705.535,268.222],["Wau",693.299,274.33]],"Sudan":[["Khartoum",708.441,248.161],["Nyala",682.936,259.837],["Port Sudan",724.055,234.608],["Kassala",721.333,248.497],["El Obeid",700.722,256.053]],"Sri Lanka":[["Colombo",866.162,276.882],["Jaffna",866.691,267.772],["Kandy",868.779,275.698],["Trincomalee",870.763,271.407],["Kalmunai",872.782,275.303]],"Spain":[["Madrid",587.658,165.278],["Barcelona",607.197,162.037],["Valencia",598.735,168.42],["Zaragoza",597.076,161.147],["Sevilla",580.089,175.391]],"South Korea":[["Seoul",1023.261,174.78],["Busan",1030.1,182.994],["Daegu",1028.671,180.43],["Daejeon",1024.616,178.833],["Gwangju",1023.052,182.818]],"South Africa":[["Pretoria",693.959,385.816],["Johannesburg",693.479,387.341],["Cape Town",661.411,413.086],["Durban",703.431,399.526],["Gqeberha",685.383,413.204]],"Somalia":[["Mogadishu",751.146,293.21],["Kismayo",741.818,301.194],["Marka",749.239,294.28],["Baidoa",745.499,289.621],["Cabudwaaq",754.082,279.18]],"Somaliland":[["Borama",743.943,266.88],["Hargeysa",746.883,268.133],["Berbera",750.048,265.201],["El Dibir",770.722,260.778],["Burao",751.779,268.26]],"Solomon Is.":[["Honiara",1133.167,331.444],["Malango",1132.391,332.317],["Noro",1123.999,327.409],["Gizo",1122.806,327.01],["Auki",1135.659,329.226]],"Slovakia":[["Bratislava",657.023,139.506],["Košice",670.86,137.619],["Nitra",660.282,138.975],["Žilina",662.465,135.923],["Banská Bystrica",663.831,137.535]],"Slovenia":[["Ljubljana",648.35,146.496],["Maribor",652.153,144.814],["Celje",650.868,145.897],["Koper",645.765,148.173],["Novo Mesto",650.563,147.32]],"Singapore":[["Singapore",946.167,295.701]],"Sierra Leone":[["Freetown",555.881,271.709],["Kenema",562.699,273.744],["Bo",560.872,273.451],["Koidu",563.429,271.187],["Makeni",559.853,270.38]],"Seychelles":[["Victoria",784.85,315.4],["Baie Sainte Anne",785.845,314.4]],"Serbia":[["Belgrade",668.217,150.653],["Niš",673.011,155.584],["Novi Sad",666.123,149.161],["Kragujevac",669.722,153.278],["Čačak",667.832,153.695]],"Senegal":[["Dakar",541.853,251.021],["Touba",547.082,250.459],["Thiès",543.58,250.702],["Kaolack",546.425,252.827],["Mbour",543.454,251.927]],"Saudi Arabia":[["Riyadh",755.74,217.708],["Jeddah",730.621,228.366],["Makkah",732.752,228.578],["Madinah",732.047,218.438],["Dammam",767.011,211.885]],"São Tomé and Principe":[["São Tomé",622.433,298.875],["Santo António",624.732,294.535],["Porto Alegre",621.78,299.885]],"San Marino":[["San Marino",641.488,153.544]],"Samoa":[["Apia",27.445,346.111],["Palauli",25.671,345.862],["Asau",24.541,345.065],["Lalomanu",28.536,346.815]],"St. Vin. and Gren.":[["Kingstown",395.909,256.149]],"Saint Lucia":[["Castries",396.646,253.348]],"St. Kitts and Nevis":[["Basseterre",390.917,242.348]],"Rwanda":[["Kigali",700.196,306.5],["Gisenyi",697.521,305.676],["Musanze",698.783,305],["Nyagatare",701.075,304.317],["Gitarama",699.189,306.915]],"Russia":[["Moscow",725.393,114.16],["Saint Petersburg",701.047,100.205],["Novosibirsk",876.439,116.591],["Yekaterinburg",802.051,110.476],["Nizhniy Novgorod",746.673,112.238]],"Romania":[["Bucharest",687.021,151.893],["Iaşi",692,142.778],["Constanţa",695.448,152.731],["Cluj-Napoca",678.667,144.111],["Braşov",685.354,147.838]],"Qatar":[["Doha",771.77,215.715],["Umm Ghuwaylīnah",770.5,214.709],["Al Khawr",771.686,214.387],["Dukhān",769.274,215.25],["Madīnat ash Shamāl",770.67,212.902]],"Portugal":[["Lisbon",569.501,170.916],["Porto",571.297,162.838],["Braga",571.923,161.495],["Coimbra",571.933,165.977],["Leiria",570.643,167.521]],"Poland":[["Warsaw",670.039,125.901],["Kraków",666.455,133.129],["Wrocław",656.767,129.657],["Łódź",664.913,127.431],["Poznań",656.433,125.31]],"Philippines":[["Manila",1003.274,251.319],["Davao",1018.709,276.423],["Budta",1014.799,275.986],["Zamboanga",1006.913,276.966],["Cebu City",1012.969,265.611]],"Peru":[["Lima",343.239,340.144],["Arequipa",361.542,354.663],["Trujillo",336.567,327.053],["Piura",331.143,317.273],["Chiclayo",333.817,322.567]],"Paraguay":[["Asunción",407.843,384.288],["Ciudad del Este",417.831,385.012],["Pedro Juan Caballero",414.204,375.164],["Encarnación",413.778,391.106],["Caacupé",409.526,384.619]],"Papua New Guinea":[["Port Moresby",1090.503,331.591],["Lae",1089.987,322.411],["Arawa",1118.553,320.766],["Mount Hagen",1080.769,319.525],["Popondetta",1094.108,329.218]],"Panama":[["Panama City",334.934,270.021],["David",325.231,271.909],["Colón",333.666,268.799],["Santiago de Veraguas",330.056,273],["Changuinola",324.933,268.567]],"Palau":[["Ngerulmud",1048.746,274.997],["Kloulklubed",1047.519,276.527],["Kayangel",1049.057,273.059],["Tobi Village",1037.072,289.984],["Sonsorol Village",1040.731,282.246]],"Pakistan":[["Islamabad",843.478,187.595],["Lahore",847.836,194.807],["Karachi",823.368,217.131],["Peshawar",838.595,186.64],["Faisalabad",843.632,195.281]],"Oman":[["Muscat",794.693,221.386],["‘Ibrī",788.386,222.581],["Şalālah",780.308,243.283],["Şaḩam",789.629,219.426],["Rustaq",791.415,222.031]],"Norway":[["Oslo",635.82,100.291],["Bergen",617.747,98.69],["Trondheim",634.65,88.565],["Stavanger",619.111,103.433],["Kristiansand",626.652,106.178]],"North Korea":[["Pyongyang",1019.181,169.887],["Hamhŭng",1025.121,166.939],["Namp’o",1018.026,170.875],["Sunch’ŏn",1019.776,168.561],["Kaesŏng",1021.848,173.431]],"Nigeria":[["Abuja",624.984,269.807],["Lagos",611.316,278.486],["Kano",628.389,260],["Ibadan",613.02,275.408],["Port Harcourt",623.378,284.075]],"Niger":[["Niamey",607.033,254.954],["Maradi",623.673,255],["Zinder",629.96,253.976],["Tahoua",617.564,250.371],["Agadez",626.637,243.422]],"Nicaragua":[["Managua",312.499,259.557],["León",310.405,258.549],["Chinandega",309.562,257.902],["Matagalpa",313.603,256.907],["Estelí",312.147,256.357]],"New Zealand":[["Wellington",1182.585,437.622],["Auckland",1182.545,422.828],["Christchurch",1175.444,445.111],["Hamilton",1184.278,425.944],["Tauranga",1187.222,425.62]],"Niue":[["Alofi",33.601,363.51]],"Cook Is.":[["Avarua",67.415,370.692]],"Netherlands":[["Amsterdam",616.299,125.42],["Rotterdam",614.931,126.925],["Utrecht",617.074,126.364],["Groningen",621.889,122.603],["Eindhoven",618.259,128.531]],"Aruba":[["Oranjestad",366.577,258.253]],"Curaçao":[["Willemstad",370.379,259.592],["Sabana Westpunt",369.486,258.765]],"Nepal":[["Kathmandu",884.402,207.661],["Pokhara",879.895,205.777],["Bharatpur",881.455,207.732],["Birgañj",882.935,209.942],["Biratnagar",890.9,211.816]],"Nauru":[["Yaren",1156.417,301.836]],"Namibia":[["Windhoek",656.944,375.198],["Rundu",665.91,359.726],["Walvis Bay",648.351,376.525],["Oshakati",652.348,359.294],["Rehoboth",656.967,377.723]],"Mozambique":[["Maputo",708.611,386.552],["Nampula",730.889,350.388],["Beira",716.13,366.145],["Chimoio",711.611,363.721],["Tete",711.956,353.855]],"Morocco":[["Rabat",577.225,186.623],["Casablanca",574.629,188.039],["Fes",583.332,186.556],["Tangier",580.668,180.776],["Marrakesh",573.333,194.553]],"W. Sahara":[["Laayoune",556.04,209.527],["Dakhla",546.807,221.051],["Boujdour",551.716,212.898],["Meharrize",563.102,212.841],["Al Mahbas",569.841,208.619]],"Montenegro":[["Podgorica",664.21,158.529],["Nikšić",663.148,157.423],["Herceg Novi",661.792,158.49],["Pljevlja",664.528,155.478],["Budva",662.797,159.043]],"Mongolia":[["Ulan Bator",956.278,140.308],["Erdenet",946.944,136.556],["Darhan",953.076,135.044],["Choibalsan",981.775,139.758],["Nalayh",957.611,140.778]],"Moldova":[["Chisinau",696.198,143.303],["Tiraspol",698.761,143.857],["Bălţi",693.095,140.79],["Rîbniţa",696.7,140.773],["Cahul",693.984,146.985]],"Monaco":[["Monaco",624.738,154.209]],"Mexico":[["Mexico City",269.575,235.238],["Tijuana",209.988,191.658],["Puebla",272.643,236.507],["Santiago de Querétaro",265.373,231.373],["León de los Aldama",261.058,229.594]],"Mauritius":[["Port Louis",791.663,367.207],["Mahébourg",792.333,368.027],["Port Mathurin",811.389,365.611],["Vingt Cinq",788.726,334.627],["Cargados Carajos",798.862,355.344]],"Mauritania":[["Nouakchott",546.738,239.714],["Nouadhibou",543.205,230.194],["Kiffa",561.993,244.598],["Néma",575.812,244.61],["Mbera",580.698,247.146]],"Malta":[["Valletta",648.383,180.334],["Żebbuġ",647.457,179.76]],"Mali":[["Bamako",573.416,257.969],["Sikasso",581.111,262.275],["Koutiala",581.783,258.709],["Ségou",579.135,255.199],["Kayes",561.854,251.841]],"Maldives":[["Male",845.03,286.083],["Fuvahmulah",844.747,300.996],["Hithadhoo",843.611,302],["Kulhudhuffushi",843.567,277.926],["Thinadhoo",843.332,298.231]],"Malaysia":[["Kuala Lumpur",938.955,289.529],["Johor Bahru",945.859,295.115],["Ipoh",936.943,284.72],["Malacca",940.802,292.68],["Kota Bharu",940.811,279.588]],"Malawi":[["Lilongwe",712.624,346.556],["Blantyre",716.695,352.617],["Mzuzu",713.402,338.219],["Zomba",717.729,351.286],["Karonga",713.111,333.111]],"Madagascar":[["Antananarivo",758.454,363.046],["Toamasina",764.674,360.497],["Antsirabe",756.778,366.219],["Mahajanga",754.389,352.389],["Fianarantsoa",756.952,371.509]],"Macedonia":[["Skopje",671.438,160.012],["Kumanovo",672.386,159.557],["Prilep",671.846,162.181],["Bitola",671.118,163.226],["Tetovo",669.905,159.967]],"Luxembourg":[["Luxembourg",620.442,134.634],["Wiltz",619.78,133.448],["Echternach",621.395,133.96]],"Lithuania":[["Vilnius",684.266,117.703],["Kaunas",679.697,116.995],["Klaipėda",670.464,114.311],["Šiauliai",677.722,113.556],["Panevėžys",681.199,114.227]],"Liechtenstein":[["Vaduz",631.739,142.862]],"Libya":[["Tripoli",643.958,190.375],["Benghazi",666.895,192.951],["Misratah",650.308,192.082],["Zliten",648.563,191.775],["Al Khums",647.54,191.171]],"Liberia":[["Monrovia",564.01,278.998],["Gbarnga",568.429,276.682],["Buchanan",566.501,280.41],["Ganta",570.052,275.883],["Kakata",565.488,278.23]],"Lesotho":[["Maseru",691.611,397.722],["Maputsoe",692.997,396.289],["Mohale's Hoek",691.59,400.505],["Mafeteng",690.792,399.41],["Butha-Buthe",694.165,395.889]],"Lebanon":[["Beirut",718.339,187.022],["Tripoli",719.481,185.222],["Sidon",717.905,188.142],["Tyre",717.313,189.089],["Zahlé",719.673,187.178]],"Latvia":[["Riga",680.353,110.18],["Daugavpils",688.444,113.722],["Liepāja",670.036,111.651],["Jelgava",679.043,111.167],["Jūrmala",679.235,110.107]],"Laos":[["Vientiane",942,240.111],["Savannakhet",949.207,244.766],["Thakhèk",949.436,241.966],["Pakse",952.663,249.599],["Ban Khoan",933.634,232.166]],"Kyrgyzstan":[["Bishkek",848.633,157.1],["Osh",842.662,164.906],["Manas",843.31,163.517],["Karakol",861.307,158.365],["Tokmok",851.005,157.194]],"Kuwait":[["Kuwait City",759.914,202.11],["Al Faḩāḩīl",760.434,203.058],["Al Jahrā’",758.86,202.208],["Al Wafrah",759.769,204.536],["Mazāri‘ al ‘Abdalī",759.073,199.859]],"Kosovo":[["Pristina",670.556,157.758],["Prizren",669.132,159.287],["Mitrovicë",669.556,157.056],["Gjakovë",668.103,158.732],["Gjilan",671.566,158.465]],"Kiribati":[["Tarawa",1176.59,295.574],["Tabwakea Village",75.041,293.279],["Makin Village",1176.612,288.785],["Rawannawi Village",1177.545,293.154],["Rungata",1188.119,304.475]],"Kenya":[["Nairobi",722.722,304.278],["Kakamega",715.841,299.053],["Mombasa",732.212,313.515],["Nakuru",720.241,301.024],["Eldoret",717.566,298.265]],"Kazakhstan":[["Astana",838.153,129.4],["Almaty",856.372,155.825],["Shymkent",832.001,158.967],["Aktobe",790.691,132.401],["Karagandy",843.674,133.994]],"Jordan":[["Amman",719.817,193.483],["Irbid",719.5,191.482],["Aqaba",716.693,201.578],["Rukban",729.011,188.953],["Mafraq",720.693,192.19]],"Japan":[["Tokyo",1065.639,181.035],["Osaka",1051.67,184.354],["Nagoya",1056.355,182.728],["Sapporo",1071.167,156.444],["Fukuoka",1034.722,188]],"Jamaica":[["Kingston",344.021,240.01],["Montego Bay",340.271,238.429],["Mandeville",341.643,239.861],["Ocho Rios",342.99,238.641],["Old Harbour",342.97,240.195]],"Italy":[["Rome",641.704,160.36],["Milan",630.632,148.452],["Naples",647.56,163.826],["Turin",625.623,149.765],["Palermo",644.545,172.945]],"Israel":[["Jerusalem",717.388,194.103],["Tel Aviv",715.935,193.064],["Haifa",716.664,190.623],["Ashdod",715.499,194.026],["Beersheba",715.971,195.827]],"Palestine":[["East Jerusalem",717.446,194.055],["Gaza",714.889,194.995],["Nablus",717.515,192.596],["Yaţţā",716.981,195.18],["Zubūbah",717.409,191.522]],"Ireland":[["Dublin",579.17,122.223],["Cork",571.765,127.007],["Limerick",571.256,124.451],["Galway",569.83,122.425],["Waterford",576.293,125.806]],"Iraq":[["Baghdad",748.003,188.865],["Al Mawşil al Jadīdah",743.685,178.891],["Erbil",746.698,179.363],["Basrah",759.268,198.305],["Karbala",746.75,191.28]],"Iran":[["تهران",771.405,181.019],["مشهد",798.686,179.006],["اصفهان",772.249,191.159],["کرج",769.972,180.558],["تبریز",754.306,173.067]],"Indonesia":[["Jakarta",956.15,320.715],["Surabaya",975.836,324.164],["Bandung",958.69,323.074],["Medan",928.889,288.056],["Palembang",949.153,309.722]],"India":[["New Delhi",857.383,204.595],["Mumbai",842.942,236.424],["Bengaluru",858.646,256.76],["Hyderabad",861.521,242.053],["Ahmedabad",841.958,223.247]],"Iceland":[["Reykjavík",527.015,86.215],["Reykjanesbær",524.796,86.673],["Akureyri",539.707,81.055],["Selfoss",530.01,86.89],["Vestmannaeyjar",532.422,88.524]],"Hungary":[["Budapest",663.468,141.672],["Debrecen",672.082,141.561],["Szeged",667.161,145.823],["Miskolc",669.26,139.656],["Pécs",660.76,146.413]],"Honduras":[["Tegucigalpa",309.311,253.061],["San Pedro Sula",306.58,248.314],["Danlí",311.389,253.222],["La Ceiba",310.726,247.468],["Puerto Cortez",306.901,247.248]],"Haiti":[["Port-au-Prince",358.871,238.188],["Port-de-Paix",357.232,233.534],["Saint-Marc",357.664,236.296],["Jacmel",358.211,239.214],["Cap-Haïtien",359.339,234.135]],"Guyana":[["Georgetown",406.149,277.318],["Linden",405.642,279.973],["New Amsterdam",408.281,279.169],["Anna Regina",405.058,275.781],["Corriverton",409.502,280.223]],"Guinea-Bissau":[["Bissau",548.008,260.455],["Gabú",552.593,259.067],["Bafatá",551.128,259.447],["Xitole",550.611,260.889],["Canchungo",546.389,258.556]],"Guinea":[["Conakry",554.409,268.207],["Nzérékoré",570.607,274.146],["Kankan",568.981,265.382],["Manéah",555.278,267.556],["Kindia",557.114,266.477]],"Guatemala":[["Guatemala City",298.289,251.198],["Cobán",298.752,248.433],["Quetzaltenango",294.923,250.518],["Jalapa",300.03,251.215],["Escuintla",297.373,252.33]],"Grenada":[["Saint George's",394.159,259.824],["Hillsborough",395.147,258.39]],"Greece":[["Athens",679.093,173.387],["Thessaloníki",676.45,164.531],["Pátra",672.45,172.513],["Lárisa",674.737,167.905],["Irákleion",683.811,182.24]],"Ghana":[["Accra",599.344,281.48],["Kumasi",594.585,277.705],["Tamale",597.202,268.664],["Takoradi",594.132,283.673],["Cape Coast",595.845,282.982]],"Germany":[["Berlin",644.702,124.919],["Hamburg",633.31,121.498],["Munich",638.585,139.542],["Köln",623.167,130.222],["Frankfurt am Main",628.947,132.948]],"Georgia":[["Tbilisi",749.447,161.029],["Batumi",738.769,161.197],["Kutaisi",742.315,159.107],["Sokhumi",736.631,156.643],["Gori",747.043,160.049]],"Gambia":[["Banjul",544.74,255.157],["Nema Kunku",547.056,255.833],["Farafenni",548,254.778],["Farato",552.611,255.333],["Bansang",551.167,255.222]],"Gabon":[["Libreville",631.512,298.692],["Port-Gentil",629.272,302.398],["Franceville",645.279,305.444],["Oyem",638.598,294.668],["Moanda",643.996,305.222]],"France":[["Paris",607.829,137.155],["Marseille",617.937,155.677],["Lyon",616.16,147.503],["Toulouse",604.812,154.653],["Nice",624.22,154.323]],"St. Pierre and Miquelon":[["Saint-Pierre",412.742,144.07],["Miquelon",412.062,143.008]],"Wallis and Futuna Is.":[["Mata-Utu",12.752,344.272],["Leava",6.139,347.644]],"St-Martin":[["Marigot",389.723,239.773]],"St-Barthélemy":[["Gustavia",390.497,240.35]],"Fr. Polynesia":[["Papeete",101.439,358.449],["Vaitoare",95.142,355.587],["Afaahiti",102.252,359.147],["Vaitape",94.17,355.025],["Atuona",136.527,332.678]],"New Caledonia":[["Nouméa",1154.83,374.247],["Wé",1157.549,369.723],["Tadine",1159.601,371.825],["Bourail",1151.658,371.89],["Poindimié",1151.104,369.791]],"Fr. S. Antarctic Lands":[["Port-aux-Français",834.065,464.497]],"Åland":[["Mariehamn",666.449,99.676],["Bomarsund",667.467,99.292],["Eckerö",665.381,99.292],["Brändö",670.151,98.628],["Kökar",669.696,100.265]],"Finland":[["Helsinki",683.118,99.435],["Tampere",679.29,95.003],["Oulu",684.894,83.292],["Turku",674.229,98.495],["Jyväskylä",685.736,92.528]],"Fiji":[["Suva",1194.751,360.456],["Lautoka",1191.502,358.723],["Labasa",1197.882,354.777],["Sigatoka",1191.69,360.477],["Tavua",1192.874,358.141]],"Ethiopia":[["Addis Ababa",729.156,269.917],["Jijiga",742.667,268.833],["Gonder",724.889,258],["Mek'ele",731.584,255.011],["Nazrēt",730.889,271.5]],"Estonia":[["Tallinn",682.512,101.877],["Tartu",689.084,105.398],["Narva",693.968,102.076],["Pärnu",681.657,105.38],["Kohtla-Järve",690.91,102.005]],"Eritrea":[["Asmara",729.773,248.873],["Keren",728.17,247.407],["Himora",722.02,252.319],["Af’abet",728.958,246.039],["Massawa",731.582,247.973]],"Eq. Guinea":[["Ciudad de la Paz",636.079,294.692],["Bata",632.553,293.787],["Malabo",629.272,287.481],["Ebebiyin",637.767,292.826],["Aconibe",636.456,295.677]],"El Salvador":[["San Salvador",302.709,254.369],["San Miguel",306.06,255.058],["Santa Ana",301.477,253.372],["Sonsonate",300.923,254.276],["San Vicente",304.051,254.53]],"Egypt":[["Cairo",704.166,199.791],["Alexandria",699.719,195.994],["Port Said",707.673,195.782],["Suez",708.421,200.088],["Al Mansurah",704.602,196.545]],"Ecuador":[["Quito",338.25,300.766],["Guayaquil",333.713,307.32],["Cuenca",336.679,309.651],["Santo Domingo de los Colorados",336.079,300.846],["Ambato",337.944,304.164]],"Dominican Rep.":[["Santo Domingo",367.026,238.427],["Santiago de los Caballeros",364.364,235.166],["San Pedro de Macorís",368.971,238.487],["La Romana",370.112,238.589],["Puerto Plata",364.372,234.022]],"Dominica":[["Roseau",395.373,248.994]],"Djibouti":[["Djibouti",743.817,261.37],["Ali Sabih",742.375,262.814],["Dikhil",741.232,262.985],["Tadjoura",742.941,260.707],["Obock",744.294,260.11]],"Greenland":[["Nuuk",427.595,86.055],["Sisimiut",421.088,76.868],["Ilulissat",429.671,69.267],["Qaqortoq",446.548,97.605],["Aasiaat",423.788,70.971]],"Faeroe Is.":[["Tórshavn",577.428,93.301],["Vágur",577.294,95.089],["Vestmanna",576.09,92.822],["Kunoy",577.841,92.32],["Kirkja",578.945,92.272]],"Denmark":[["Copenhagen",641.885,114.413],["Århus",634.036,112.811],["Odense",634.628,115.347],["Aalborg",633.062,109.84],["Esbjerg",628.173,115.099]],"Czechia":[["Prague",648.069,133.04],["Brno",655.36,136.016],["Ostrava",660.94,133.885],["Pilsen",644.592,134.175],["Liberec",650.187,130.776]],"N. Cyprus":[["Kyrenia",711.058,182.212],["Mórfou",709.978,182.671],["Rizokárpaso",714.597,181.343],["Tríkomo",712.972,182.379]],"Cyprus":[["Nicosia",711.18,182.757],["Limassol",710.126,184.387],["Larnaca",712.093,183.593],["Famagusta",713.138,182.917],["Paphos",708.082,184.077]],"Cuba":[["Havana",325.39,222.89],["Santiago de Cuba",347.261,233.257],["Camagüey",340.277,228.731],["Holguín",345.79,230.376],["Guantánamo",349.303,232.852]],"Croatia":[["Zagreb",653.26,147.285],["Split",654.797,154.97],["Rijeka",648.141,148.911],["Osijek",662.314,148.165],["Zadar",650.75,152.947]],"Côte d'Ivoire":[["Yamoussoukro",582.411,277.265],["Abidjan",586.661,282.152],["Bouaké",583.232,274.354],["Korhogo",581.235,268.473],["Daloa",578.499,277.075]],"Costa Rica":[["San José",319.717,266.887],["Limón",323.214,266.697],["Liberia",315.207,264.549],["Puntarenas",317.207,266.744],["San Isidro",321.01,268.775]],"Dem. Rep. Congo":[["Kinshasa",651.045,314.425],["Lubumbashi",691.598,338.87],["Mbuji-Mayi",678.633,320.453],["Kisangani",683.97,298.282],["Kananga",674.722,319.654]],"Congo":[["Brazzaville",650.944,314.22],["Pointe-Noire",639.545,315.92],["Dolisie",642.222,313.995],["Nkayi",644.286,313.947],["Impfondo",660.199,294.606]],"Comoros":[["Moroni",744.183,339.007],["Moutsamoudou",747.998,340.556],["Fomboni",745.812,340.959],["Ouellah",744.44,337.968],["Chindini",744.97,339.744]],"Colombia":[["Bogotá",353.061,284.634],["Cali",344.934,288.565],["Medellín",348.095,279.183],["Barranquilla",350.729,263.438],["Cartagena",348.356,265.339]],"China":[["Beijing",987.991,166.975],["Shanghai",1004.86,195.926],["Chongqing",955.192,201.466],["Chengdu",946.889,197.778],["Guangzhou",977.5,222.944]],"Macao":[["Macau",978.487,225.998]],"Hong Kong":[["Hong Kong",980.582,225.739]],"Chile":[["Santiago",364.506,411.523],["Antofagasta",365.342,378.837],["Viña del Mar",361.494,410.082],["Puerto Montt",356.859,438.231],["Arica",365.665,361.585]],"Chad":[["N'Djamena",650.148,259.644],["Moundou",653.591,271.419],["Abéché",669.441,253.903],["Sarh",661.278,269.515],["Kelo",652.689,268.971]],"Central African Rep.":[["Bangui",661.85,285.463],["Carnot",652.924,283.524],["Berbérati",652.64,285.796],["Bambari",668.919,280.774],["Bouar",651.987,280.22]],"Cabo Verde":[["Praia",521.625,250.228],["Mindelo",516.732,243.7],["Espargos",523.518,244.149],["Tarrafal",520.827,249.071],["Sal Rei",523.609,246.08]],"Canada":[["Ottawa",347.673,148.629],["Toronto",335.387,154.489],["Montréal",354.707,148.304],["Calgary",219.716,129.833],["Edmonton",221.771,121.499]],"Cameroon":[["Yaoundé",638.389,287.111],["Douala",632.348,286.506],["Bamenda",633.82,280.134],["Bafoussam",634.725,281.741],["Maroua",647.72,264.697]],"Cambodia":[["Phnom Penh",949.72,261.459],["Takeo",949.283,263.364],["Siem Reap",946.202,255.461],["Battambang",943.994,256.324],["Paoy Paet",941.879,254.473]],"Myanmar":[["Nay Pyi Taw",920.432,234.183],["Yangon",920.52,243.982],["Mandalay",920.279,226.751],["Mawlamyine",925.428,245.032],["Kalemyo",913.547,222.7]],"Burundi":[["Gitega",699.749,311.424],["Bujumbura",697.871,311.273],["Ngozi",699.435,309.692],["Rumonge",698.129,313.245],["Cibitoke",697.083,309.623]],"Burkina Faso":[["Ouagadougou",594.887,258.781],["Bobo-Dioulasso",585.684,262.731],["Koudougou",592.11,259.16],["Ouahigouya",591.941,254.744],["Kaya",596.388,256.372]],"Bulgaria":[["Sofia",677.747,157.675],["Plovdiv",682.5,159.487],["Varna",693.034,155.936],["Burgas",691.563,158.312],["Stara Zagora",685.475,158.56]],"Brunei":[["Bandar Seri Begawan",983.134,283.699],["Kuala Belait",980.771,284.721],["Telisai",981.878,284.215]],"Brazil":[["Brasília",440.234,352.599],["São Paulo",444.546,378.492],["Rio de Janeiro",456.059,376.355],["Belo Horizonte",453.541,366.403],["Salvador",471.697,343.252]],"Botswana":[["Gaborone",686.362,382.182],["Francistown",691.693,370.567],["Maun",678.056,366.611],["Molepolole",684.984,381.355],["Serowe",689.036,374.625]],"Bosnia and Herz.":[["Sarajevo",661.188,153.838],["Banja Luka",657.354,150.737],["Zenica",659.68,152.661],["Tuzla",662.224,151.539],["Mostar",659.36,155.522]],"Bolivia":[["Sucre",382.457,363.444],["La Paz",372.833,355],["Santa Cruz de la Sierra",389.396,359.288],["Cochabamba",379.467,357.94],["Oruro",376.356,359.905]],"Bhutan":[["Thimphu",898.806,208.446],["Phuntsholing",897.961,210.494],["Tsirang",900.41,209.927],["Pemagatshel",904.677,209.874],["Geylegphug",901.626,210.439]],"Benin":[["Porto-Novo",608.679,278.345],["Parakou",608.768,268.876],["Abomey",606.637,276.057],["Djougou",605.553,267.638],["Nikki",610.702,266.866]],"Belize":[["Belmopan",304.12,242.488],["Belize City",306.008,241.668],["San Ignacio",303.101,242.804],["San Pedro",306.78,240.28],["Orange Walk",304.789,239.729]],"Belgium":[["Brussels",614.496,130.499],["Antwerp",614.668,129.265],["Gent",612.389,129.833],["Charleroi",614.815,131.962],["Liège",618.558,131.221]],"Belarus":[["Minsk",691.888,120.333],["Homyel'",703.251,125.218],["Hrodna",679.43,121.081],["Viciebsk",700.683,116.032],["Mahilioŭ",701.135,120.304]],"Barbados":[["Bridgetown",401.266,256.309]],"Bangladesh":[["Dhaka",901.358,220.965],["Chattogram",906.106,225.539],["Khulna",898.548,223.967],["Rangpur",897.505,214.178],["Rajshahi",895.337,218.753]],"Bahrain":[["Manama",768.619,212.574]],"Bahamas":[["Nassau",342.19,216.473],["Lucaya",337.778,211.556],["West End",336.743,211.043],["Cooper’s Town",341.629,210.429],["San Andros",339.833,216.444]],"Azerbaijan":[["Baku",766.307,165.408],["Ganja",754.538,164.395],["Yevlakh",757.167,164.606],["Naxçıvan",751.374,169.304],["Lankaran",762.835,170.819]],"Austria":[["Vienna",654.574,139.305],["Graz",651.473,143.109],["Linz",647.62,138.979],["Salzburg",643.48,140.669],["Innsbruck",637.982,142.458]],"Australia":[["Canberra",1097.094,417.611],["Sydney",1104.024,412.893],["Melbourne",1083.211,426.047],["Brisbane",1110.094,391.56],["Perth",986.205,406.507]],"Norfolk Island":[["Kingston",1159.888,396.849]],"Ashmore and Cartier Is.":[["Canberra",1097.094,417.611],["Sydney",1104.024,412.893],["Melbourne",1083.211,426.047],["Brisbane",1110.094,391.56],["Perth",986.205,406.507]],"Armenia":[["Yerevan",748.375,166.075],["Gyumri",746.154,164.023],["Vanadzor",748.323,163.975],["Hrazdan",749.186,164.944],["Kapan",754.689,169.308]],"Argentina":[["Buenos Aires",405.409,415.377],["Córdoba",386.038,404.688],["Rosario",397.869,409.823],["Mar del Plata",408.146,426.668],["San Miguel de Tucumán",382.632,389.387]],"Antigua and Barb.":[["Saint John’s",393.856,242.93],["Barbuda Parish",394.078,241.253]],"Angola":[["Luanda",644.114,329.456],["Calumbo",644.731,330.49],["Lubango",644.975,349.724],["Huambo",652.464,342.587],["Benguela",644.676,341.923]],"Andorra":[["Andorra la Vella",605.07,158.307]],"Algeria":[["Algiers",610.292,177.559],["Oran",597.88,181.003],["Constantine",622.049,178.783],["Annaba",625.889,177],["Blida",609.426,178.433]],"Albania":[["Tirana",666.062,162.242],["Durrës",664.849,162.255],["Vlorë",664.946,165.101],["Elbasan",666.941,162.962],["Shkodër",665.042,159.772]],"Afghanistan":[["Kabul",830.574,184.906],["Herāt",807.332,185.506],["Mazār-e Sharīf",823.703,177.637],["Kandahār",819.034,194.622],["Jalālābād",834.838,185.245]],"Sint Maarten":[["Philipsburg",389.847,239.913]],"Indian Ocean Ter.":[["Indian Ocean Ter.",952.1764,335.0102]],"Heard I. and McDonald Is.":[["Heard I. and McDonald Is.",845.0266,476.8677]],"Siachen Glacier":[["Siachen Glacier",857.5395,181.9757]],"Antarctica":[["Antarctica",848.153,545.9549]]}$cities$::jsonb;
 allowed constant text[]:=string_to_array($map$Zimbabwe|Zambia|Yemen|Vietnam|Venezuela|Vatican|Vanuatu|Uzbekistan|Uruguay|Micronesia|Marshall Is.|N. Mariana Is.|U.S. Virgin Is.|Guam|American Samoa|Puerto Rico|United States of America|S. Geo. and the Is.|Br. Indian Ocean Ter.|Saint Helena|Pitcairn Is.|Anguilla|Falkland Is.|Cayman Is.|Bermuda|British Virgin Is.|Turks and Caicos Is.|Montserrat|Jersey|Guernsey|Isle of Man|United Kingdom|United Arab Emirates|Ukraine|Uganda|Turkmenistan|Turkey|Tunisia|Trinidad and Tobago|Tonga|Togo|Timor-Leste|Thailand|Tanzania|Tajikistan|Taiwan|Syria|Switzerland|Sweden|eSwatini|Suriname|S. Sudan|Sudan|Sri Lanka|Spain|South Korea|South Africa|Somalia|Somaliland|Solomon Is.|Slovakia|Slovenia|Singapore|Sierra Leone|Seychelles|Serbia|Senegal|Saudi Arabia|São Tomé and Principe|San Marino|Samoa|St. Vin. and Gren.|Saint Lucia|St. Kitts and Nevis|Rwanda|Russia|Romania|Qatar|Portugal|Poland|Philippines|Peru|Paraguay|Papua New Guinea|Panama|Palau|Pakistan|Oman|Norway|North Korea|Nigeria|Niger|Nicaragua|New Zealand|Niue|Cook Is.|Netherlands|Aruba|Curaçao|Nepal|Nauru|Namibia|Mozambique|Morocco|W. Sahara|Montenegro|Mongolia|Moldova|Monaco|Mexico|Mauritius|Mauritania|Malta|Mali|Maldives|Malaysia|Malawi|Madagascar|Macedonia|Luxembourg|Lithuania|Liechtenstein|Libya|Liberia|Lesotho|Lebanon|Latvia|Laos|Kyrgyzstan|Kuwait|Kosovo|Kiribati|Kenya|Kazakhstan|Jordan|Japan|Jamaica|Italy|Israel|Palestine|Ireland|Iraq|Iran|Indonesia|India|Iceland|Hungary|Honduras|Haiti|Guyana|Guinea-Bissau|Guinea|Guatemala|Grenada|Greece|Ghana|Germany|Georgia|Gambia|Gabon|France|St. Pierre and Miquelon|Wallis and Futuna Is.|St-Martin|St-Barthélemy|Fr. Polynesia|New Caledonia|Fr. S. Antarctic Lands|Åland|Finland|Fiji|Ethiopia|Estonia|Eritrea|Eq. Guinea|El Salvador|Egypt|Ecuador|Dominican Rep.|Dominica|Djibouti|Greenland|Faeroe Is.|Denmark|Czechia|N. Cyprus|Cyprus|Cuba|Croatia|Côte d'Ivoire|Costa Rica|Dem. Rep. Congo|Congo|Comoros|Colombia|China|Macao|Hong Kong|Chile|Chad|Central African Rep.|Cabo Verde|Canada|Cameroon|Cambodia|Myanmar|Burundi|Burkina Faso|Bulgaria|Brunei|Brazil|Botswana|Bosnia and Herz.|Bolivia|Bhutan|Benin|Belize|Belgium|Belarus|Barbados|Bangladesh|Bahrain|Bahamas|Azerbaijan|Austria|Australia|Indian Ocean Ter.|Heard I. and McDonald Is.|Norfolk Island|Ashmore and Cartier Is.|Armenia|Argentina|Antigua and Barb.|Angola|Andorra|Algeria|Albania|Afghanistan|Siachen Glacier|Antarctica|Sint Maarten$map$,'|');
begin
 if ticket is null or ticket !~ '^[a-f0-9]{32}$' or pin is null or length(pin)>16 or action is null then raise exception 'invalid'; end if;
 ident:=encode(sha256(convert_to(ticket,'UTF8')),'hex');
 if action='create' then
   delete from world_match.field_rooms where updated<now()-interval '48 hours';
   pin:=upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
   insert into world_match.field_rooms(code) values(pin);
 end if;
 select * into r from world_match.field_rooms where code=pin and updated>now()-interval '48 hours' for update;
 if not found then raise exception 'missing'; end if;
 me:=r.keys->>ident;
 if action in ('create','join') and me is null then
   if r.turn<>0 or cardinality(r.players)>=6 then raise exception 'closed';end if;
   if nation is null or not(nation=any(allowed)) or r.board ? nation then raise exception 'occupied';end if;
   me:=nation;
   r.players:=array_append(r.players,me);
   r.keys:=r.keys||jsonb_build_object(ident,me);
   r.board:=r.board||jsonb_build_object(me,jsonb_build_array(me,30));r.fuel:=r.fuel||jsonb_build_object(me,30);
 elsif me is null then raise exception 'missing';
 elsif action in ('bot','side','goal') then
   if me is distinct from r.host or r.turn<>0 then raise exception 'waiting';end if;
   if action='bot' then
     if cardinality(r.players)>=6 or cardinality(r.bots)>=4 then raise exception 'closed';end if;
     if destination is null or not(destination=any(allowed)) or r.board ? destination then raise exception 'occupied';end if;
     r.players:=array_append(r.players,destination);r.bots:=array_append(r.bots,destination);
     r.board:=r.board||jsonb_build_object(destination,jsonb_build_array(destination,30));
     r.fuel:=r.fuel||jsonb_build_object(destination,30);
   elsif action='side' then
     if destination is null or not(destination=any(r.players)) or amount is null or amount not in (0,1,2) then raise exception 'invalid';end if;
     if amount=0 then r.teams:=r.teams-destination;
     else r.teams:=r.teams||jsonb_build_object(destination,case when amount=1 then 'blue' else 'red' end);end if;
   else
     if amount is null or amount not in (12,24,48) then raise exception 'invalid';end if;
     r.goal:=amount;
   end if;
   r.prepared:='{}';
 elsif action='ready' then
   if r.turn<>0 then raise exception 'waiting';end if;
   if me=any(r.prepared) then r.prepared:=array_remove(r.prepared,me);
   else r.prepared:=array_append(r.prepared,me);end if;
 elsif action='transfer' then
   if me<>r.host or destination is null or not(destination=any(r.players)) or coalesce((r.seen->>destination)::numeric,0)<extract(epoch from clock_timestamp())-20 then raise exception 'waiting';end if;
   r.host:=destination;
 elsif action='remove' then
   if me<>r.host or r.turn<>0 or destination is null or destination=me or not(destination=any(r.players)) then raise exception 'waiting';end if;
   r.players:=array_remove(r.players,destination);r.prepared:='{}';
   r.teams:=r.teams-destination;r.bots:=array_remove(r.bots,destination);
   r.seen:=r.seen-destination;r.board:=r.board-destination;r.fuel:=r.fuel-destination;
   select jsonb_object_agg(key,value) into r.keys from jsonb_each_text(r.keys) where value<>destination;
   r.comms:='[]';
 elsif action in ('chat','signal','radio','ping') then
   if destination is null or length(trim(destination)) not between 1 and 180 then raise exception 'invalid';end if;
   if action in ('radio','ping') and (r.turn=0 or not (r.teams ? me)) then raise exception 'waiting';end if;
   if action in ('ping','signal') and (not(destination=any(allowed)) or city is null or city<0 or city>=coalesce(jsonb_array_length(sites->destination),1)) then raise exception 'invalid';end if;
   if exists(select 1 from jsonb_array_elements(r.comms) m where m->>0=me and (m->>3)::numeric>extract(epoch from clock_timestamp())-1) then raise exception 'slow';end if;
   r.comms:=jsonb_build_array(jsonb_build_array(me,trim(destination),case when action in ('signal','ping') then city end,extract(epoch from clock_timestamp()),case when action in ('radio','ping') then r.teams->>me end))||r.comms;
   if jsonb_array_length(r.comms)>30 then r.comms:=r.comms-30;end if;
 elsif action='rematch' then
   if r.winner is null or me<>r.host then raise exception 'waiting';end if;
   r.campaign:=null;r.wings:='{}';r.field:='{}';r.fleet:='{}';r.money:='{}';r.next_plan:=12;r.comms:='[]';r.turn:=0;r.elapsed:=0;r.rate:=1;r.winner:=null;r.orders:='{}';r.report:='[]';r.prepared:='{}';
   r.neutral:='{}';r.neutral_hp:='{}';r.sea:='{}';r.zones:='{}';r.cover:='{}';r.board:='{}';
   foreach p in array r.players loop
     r.board:=r.board||jsonb_build_object(p,jsonb_build_array(p,30));r.fuel:=r.fuel||jsonb_build_object(p,30);
   end loop;
 elsif action='start' then
   if cardinality(r.players)-cardinality(r.bots)<2 then raise exception 'humans';end if;
   if (select count(distinct coalesce(r.teams->>v,v)) from unnest(r.players) v)<2 then raise exception 'rivals';end if;
   if exists(select 1 from unnest(r.players) v where v<>me and not (v=any(r.bots)) and (not(v=any(r.prepared)) or coalesce((r.seen->>v)::numeric,0)<extract(epoch from clock_timestamp())-20)) then raise exception 'unready';end if;
   if me<>coalesce(r.host,r.players[1]) or r.turn<>0 or cardinality(r.players)<2 then raise exception 'waiting';end if;
   foreach p in array r.players loop
     r.money:=r.money||jsonb_build_object(p,60);
     if regions ? p then
       r.fleet:=r.fleet||jsonb_build_object(gen_random_uuid()::text,jsonb_build_object('owner',p,'port',p,'kind','cargo','capt',0,'hp',100,'ready',0,'zone',-1));
     end if;
   end loop;
   r.campaign:='{"stance":{},"deals":{},"wars":{},"peace":{},"offers":{},"trade":{},"subjects":{},"cities":{},"jobs":{},"stocks":{},"policy":{},"unrest":{},"designs":{},"leaders":{},"templates":{}}';
   foreach p in array r.players loop
     r.campaign:=jsonb_set(r.campaign,array['stocks',p],'{"steel":30,"coal":20,"aluminum":12,"manpower":30}');
   end loop;
   r.turn:=1;r.opened:=clock_timestamp();
 elsif action not in ('poll','join','offer','accept','canceldeal','stance','construct','train','design','policy','market','declare','truce','tradepact','alliance','template','commander','marshal','upgrade','rail','trainset','dispatch','assign','stage','muster','march','assault','return','build','sail','speed','order','recall','strike','patrol','raid','service','aircraft','armor','blockade','escort','landing') then raise exception 'invalid';end if;

 if r.turn>0 and r.campaign is not null then
    r.campaign:=world_match.normalize_logistics43(r.campaign,r.players);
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

 -- Advance the authoritative clock only once under the room row lock.
 stamp:=clock_timestamp();
 r.seen:=r.seen||jsonb_build_object(me,extract(epoch from stamp));
 if r.host is null or extract(epoch from stamp)-coalesce((r.seen->>r.host)::numeric,0)>35 then r.host:=me;end if;
 if r.turn>0 and r.winner is null then
   -- Lazily initialize ongoing v38 matches without overwriting launched orders.
   foreach p in array r.players loop
     for idx in 1..3 loop
       wing_id:=p||':'||idx;
       if not (r.wings ? wing_id) then
         r.wings:=r.wings||jsonb_build_object(wing_id,jsonb_build_object('hp',100,'fuel',100,'ready',0));
       end if;
     end loop;
   end loop;
   until_time:=r.elapsed+greatest(0,extract(epoch from stamp-r.opened))*r.rate;
   if cardinality(r.bots)>0 then until_time:=least(until_time,r.elapsed+35*r.rate);end if;
   r.opened:=stamp;
   -- Jump directly between arrivals and battle pulses, even after reconnecting.
   loop
     select key,value into oid,obj from jsonb_each(r.orders)
       -- A patrol arriving at the same instant protects the target.
       order by (value->>'due')::numeric,case when value->>'kind'='patrol' then 0 else 1 end,key limit 1;
     event_time:=coalesce((obj->>'due')::numeric,until_time);
     if cardinality(r.bots)>0 and r.next_plan<=until_time and (oid is null or r.next_plan<event_time) then
       event_time:=r.next_plan;oid:='plan';
     end if;
     if exists(
       select 1 from jsonb_each(r.fleet) a join jsonb_each(r.fleet) b
         on a.key<>b.key and a.value->>'zone'=b.value->>'zone'
       where (a.value->>'zone')::int>=0
         and (a.value->>'ready')::numeric<=until_time and (b.value->>'ready')::numeric<=until_time
         and coalesce((a.value->>'hp')::int,100)>0 and coalesce((b.value->>'hp')::int,100)>0
         and not coalesce((a.value->>'sunk')::boolean,false) and not coalesce((b.value->>'sunk')::boolean,false)
         and not world_match.allied_v6(r.teams,a.value->>'owner',b.value->>'owner') and (r.campaign is null or (r.campaign->'wars'->>world_match.pair40(a.value->>'owner',b.value->>'owner'))::numeric<=r.elapsed)
     ) then
       next_naval:=floor(r.elapsed/3)*3+3;
       if next_naval<=until_time and (oid is null or next_naval<event_time) then
         event_time:=next_naval;oid:='naval';obj:=null;
       end if;
     end if;
     add_days:=floor(least(event_time,until_time)/24)::int-floor(r.elapsed/24)::int;
     if r.campaign is not null then r:=world_match.tick40(r,least(event_time,until_time),add_days,sites);end if;
     if add_days>0 then
       foreach p in array r.players loop
         nowday:=floor(least(event_time,until_time)/24)*24;
         select count(*) into pays from jsonb_each(r.fleet) f where f.value->>'kind'='dock' and f.value->>'owner'=p
         and r.board->(f.value->>'port')->>0=p and (f.value->>'ready')::numeric<=nowday
         and coalesce((f.value->>'hp')::int,100)>0 and not coalesce((f.value->>'sunk')::boolean,false)
         and not coalesce(r.sea->(f.value->>'port')->>2='blockade' and (r.sea->(f.value->>'port')->>1)::numeric>nowday and not world_match.allied_v6(r.teams,p,r.sea->(f.value->>'port')->>0),false)
         and world_match.power7(r.fleet,r.teams,p,regions->>(f.value->>'port'),nowday)>=0;
         r.money:=r.money||jsonb_build_object(p,least(500,(r.money->>p)::int+add_days*(4+9*pays)));
         r.fuel:=r.fuel||jsonb_build_object(p,least(80,2*pays*add_days+(r.fuel->>p)::int+6*add_days));
       end loop;
       for src,cell in select key,value from jsonb_each(r.board) loop
         select count(*) into count_outside from jsonb_each(r.zones) where split_part(key,':',1)=src and value->>0 is not null and not world_match.allied_v6(r.teams,value->>0,cell->>0);
         cutoff:=coalesce(jsonb_array_length(sites->src),0)>=3 and count_outside>=ceil((jsonb_array_length(sites->src)-1)*0.75);
         gate:=case when jsonb_array_length(coasts->src)=3 then
           case when not world_match.allied_v6(r.teams,r.sea->src->>0,cell->>0) and r.sea->src->>2='blockade' then (r.sea->src->>1)::numeric else 0 end
           else until_time+1 end;
         trapped:=case when cutoff then greatest(0,least(add_days,ceil(gate/24)::int-1-floor(r.elapsed/24)::int)) else 0 end;
         boost:=greatest(1,(cell->>1)::int-2*trapped);
         if boost<120 then boost:=least(120,boost+2*(add_days-trapped));end if;
         garrison_hp:=coalesce((cell->>2)::numeric,(cell->>1)::numeric*100);
         garrison_hp:=greatest(100,least(boost*100,garrison_hp+200*add_days-400*trapped));
         r.board:=jsonb_set(r.board,array[src],jsonb_build_array(cell->>0,boost,garrison_hp));
       end loop;
     end if;
     r.elapsed:=least(event_time,until_time);
     for ship_id,boat in select key,value from jsonb_each(r.fleet)
       where coalesce((value->>'sunk')::boolean,false)
         and coalesce((value->>'sunkAt')::numeric,0)<r.elapsed-72
     loop r.fleet:=r.fleet-ship_id;end loop;
     exit when oid is null or event_time>until_time;
     if oid='naval' then
       fleet_snapshot:=r.fleet;
       for ship_id,boat in
         select key,value from jsonb_each(fleet_snapshot)
         where (value->>'zone')::int>=0 and (value->>'ready')::numeric<=event_time
           and coalesce((value->>'hp')::int,100)>0 and not coalesce((value->>'sunk')::boolean,false)
       loop
         select coalesce(sum(coalesce((e.value->>'fire')::int,0)+case e.value->>'kind' when 'carrier' then 2 when 'sub' then 5 when 'war' then 4 when 'cargo' then 1 else 0 end),0)::int
           into enemy_power
         from jsonb_each(fleet_snapshot) e
         where e.key<>ship_id and e.value->>'zone'=boat->>'zone'
           and (e.value->>'ready')::numeric<=event_time
           and coalesce((e.value->>'hp')::int,100)>0 and not coalesce((e.value->>'sunk')::boolean,false)
           and not world_match.allied_v6(r.teams,boat->>'owner',e.value->>'owner') and (r.campaign is null or (r.campaign->'wars'->>world_match.pair40(boat->>'owner',e.value->>'owner'))::numeric<=r.elapsed);
         if enemy_power>0 then
           select coalesce(sum(case f.value->>'kind' when 'carrier' then 2 when 'sub' then 5 when 'war' then 4 when 'cargo' then 1 else 0 end),0)::int
             into friendly_power
           from jsonb_each(fleet_snapshot) f
           where f.key<>ship_id and f.value->>'zone'=boat->>'zone'
             and (f.value->>'ready')::numeric<=event_time
             and coalesce((f.value->>'hp')::int,100)>0 and not coalesce((f.value->>'sunk')::boolean,false)
             and world_match.allied_v6(r.teams,boat->>'owner',f.value->>'owner');
           damage:=greatest(5,least(38,5+enemy_power*5-friendly_power*2+case when boat->>'kind'='cargo' then 8 else 0 end));
           damage:=greatest(2,damage-coalesce((boat->>'armor')::int,0)*2);
           ship_hp:=greatest(0,coalesce((boat->>'hp')::int,100)-damage);
           if ship_hp=0 then
             r.fleet:=jsonb_set(r.fleet,array[ship_id],boat||jsonb_build_object('hp',0,'sunk',true,'sunkAt',event_time),true);
             r.comms:=jsonb_build_array(jsonb_build_array(boat->>'owner',
               (case boat->>'kind' when 'carrier' then 'ناو هواپیمابر' when 'sub' then 'زیردریایی' when 'cargo' then 'کشتی ترابری' else 'ناو جنگی' end)||' متعلق به '||coalesce(boat->>'owner','یک بازیکن')||' غرق شد',null,extract(epoch from stamp),null))||r.comms;
           else
             r.fleet:=jsonb_set(r.fleet,array[ship_id],boat||jsonb_build_object('hp',ship_hp),true);
           end if;
         end if;
       end loop;
       if jsonb_array_length(r.comms)>40 then
         r.comms:=(select coalesce(jsonb_agg(msg order by ord), '[]'::jsonb) from
           (select value msg,ordinality ord from jsonb_array_elements(r.comms) with ordinality where ordinality<=40) q);
       end if;
       continue;
     end if;
     if oid='plan' then
       r.next_plan:=r.elapsed+18;
       foreach p in array r.bots loop
         for idx in 1..3 loop
           wing_id:=p||':'||idx; squad:=r.wings->wing_id;
           if (squad->>'ready')::numeric<=r.elapsed and (squad->>'hp')::int<=40 and (r.money->>p)::int>=12 then
             r.money:=r.money||jsonb_build_object(p,(r.money->>p)::int-12);
             r.wings:=jsonb_set(r.wings,array[wing_id],jsonb_build_object('hp',100,'fuel',100,'ready',r.elapsed+16,'result','تعمیر'));
           end if;
         end loop;
         if r.campaign is null then r:=world_match.plan_v8(r,p,sites,coasts,allowed);else r:=world_match.bot40(r,p,sites,coasts,allowed);end if;
       end loop;
       continue;
     end if;
     p:=obj->>'owner';dst:=obj->>'dst';sent:=(obj->>'units')::int;
     idx:=(obj->>'city')::int;kind:=obj->>'kind';place:=dst||':'||idx;
     attacker_losses:=0;defender_losses:=0;defense_skill:=0;defender_commanders:='[]'::jsonb;
     defender:=r.board->dst->>0;
     held:=coalesce((r.board->dst->>1)::int,(r.neutral->>dst)::int,5);
     defender_hp:=coalesce((r.board->dst->>2)::numeric,held*100);
     if defender is null then defender_hp:=coalesce((r.neutral_hp->>dst)::numeric,held*100);end if;
     if idx>0 then
       defender:=coalesce(r.zones->place->>0,defender);
       held:=coalesce((r.zones->place->>1)::int,3);
       defender_hp:=coalesce((r.zones->place->>2)::numeric,held*100);
     end if;
     defender_before:=defender;
     r.orders:=r.orders-oid;
     if r.campaign is not null and kind in ('order','landing','armor','strike','blockade') and not world_match.allied_v6(r.teams,p,defender)
        and not coalesce((r.campaign->'wars'->>world_match.pair40(p,coalesce(defender,dst)))::numeric<=event_time,false) then
       -- A different combatant captured the destination in transit. Do not start an undeclared war.
       src:=obj->>'src';from_key:=src||':'||(obj->>'base');
       if kind in ('order','landing','armor') and world_match.owner40(r,from_key)=p then
         cell:=case when obj->>'base'='0' then r.board->src else r.zones->from_key end;
         v40:=jsonb_build_array(p,coalesce((cell->>1)::int,0)+sent,coalesce((cell->>2)::numeric,(cell->>1)::numeric*100,0)+coalesce((obj->>'hp')::numeric,sent*100));
         if obj->>'base'='0' then r.board:=jsonb_set(r.board,array[src],v40);else r.zones:=jsonb_set(r.zones,array[from_key],v40);end if;
       end if;
       continue;
     end if;
     if kind in ('escort','blockade') then
       old_owner:=r.board->dst->>0;
       if kind='escort' and world_match.allied_v6(r.teams,old_owner,p) then
         r.sea:=r.sea||jsonb_build_object(dst,jsonb_build_array(p,event_time+36,kind));
       elsif kind='blockade' and not world_match.allied_v6(r.teams,old_owner,p) and
         not coalesce((r.sea->dst->>1)::numeric>event_time and r.sea->dst->>2='escort' and world_match.allied_v6(r.teams,r.sea->dst->>0,old_owner),false) then
         r.sea:=r.sea||jsonb_build_object(dst,jsonb_build_array(p,event_time+72,kind));
       else kind:='intercepted';end if;
     elsif kind in ('patrol','strike','raid') then
       wing_id:=obj->>'wing';squad:=r.wings->wing_id;
       hp:=coalesce((squad->>'hp')::int,100);
       result_text:='هدف تغییر کرد';blocked:=false;
       if kind='patrol' then
         if world_match.allied_v6(r.teams,defender,p) then
           -- Rotate the previous patrol back to base when relief arrives.
           guard_id:=r.cover->place->>2;
           if guard_id is not null and (r.cover->place->>1)::numeric>event_time and (r.wings ? guard_id) then
             r.wings:=jsonb_set(r.wings,array[guard_id],(r.wings->guard_id)||jsonb_build_object(
               'depart',event_time,'ready',(r.wings->guard_id->>'ready')::numeric-(r.cover->place->>1)::numeric+event_time,
               'result','پایان گشت'));
           end if;
           r.cover:=r.cover||jsonb_build_object(place,jsonb_build_array(p,event_time+32,wing_id));
           result_text:='گشت دفاعی';
         elsif wing_id is not null then
           squad:=squad||jsonb_build_object('ready',event_time*2-(obj->>'start')::numeric);
         end if;
       else
         boat:=r.fleet->(obj->>'ship');
         if kind='raid' then
           defender:=boat->>'owner';
           if boat is null or world_match.allied_v6(r.teams,defender,p) or coalesce((boat->>'hp')::int,100)<=0
             or coalesce((boat->>'sunk')::boolean,false) or boat->>'zone' is distinct from obj->>'zone'
             or (boat->>'ready')::numeric>event_time then
             blocked:=true; result_text:='هدف جابه‌جا یا منهدم شد';
           end if;
         elsif world_match.allied_v6(r.teams,defender,p) then blocked:=true;
         end if;
         -- Patrols cover the city and its port. A distant vessel relies on its own defenses.
         if not blocked and (kind='strike' or obj->>'zone'='-1')
            and world_match.allied_v6(r.teams,r.cover->place->>0,defender)
            and (r.cover->place->>1)::numeric>event_time then
           guard_id:=r.cover->place->>2;
           guard_hp:=coalesce((r.wings->guard_id->>'hp')::int,100);
           damage:=24+round(guard_hp*.24)::int;
           guard_hp:=greatest(0,guard_hp-17-round(hp*.17)::int);
           hp:=greatest(0,hp-greatest(1,damage-world_match.stat40(r.campaign,p,'jet',1)*4));
           if guard_id is not null then
             r.wings:=jsonb_set(r.wings,array[guard_id],(r.wings->guard_id)||jsonb_build_object(
               'hp',guard_hp,'result',case when guard_hp=0 then 'سقوط در دفاع' else 'نبرد هوایی' end));
           end if;
           if guard_hp=0 then r.cover:=r.cover-place;end if;
           if guard_hp>0 or hp=0 then
             blocked:=true;kind:='intercepted'; result_text:='رهگیری شد';
           end if;
         end if;
         if not blocked and kind='raid' then
           hp:=greatest(0,hp-case boat->>'kind' when 'carrier' then 26 when 'war' then 20 else 8 end);
           if hp>0 then
             ship_hp:=greatest(0,coalesce((boat->>'hp')::int,100)-round(28+hp*.30+world_match.stat40(r.campaign,p,'jet',0)*4)::int);
             result_text:=case when ship_hp=0 then (case when boat->>'kind'='dock' then 'اسکله تخریب شد' else 'کشتی غرق شد' end) else 'سلامت هدف '||ship_hp||'٪' end;
             boat:=boat||jsonb_build_object('hp',ship_hp);
             if ship_hp=0 then
               boat:=boat||jsonb_build_object('sunk',true,'sunkAt',event_time);
               r.comms:=jsonb_build_array(jsonb_build_array(p,result_text||' · '||defender,null,extract(epoch from stamp),null))||r.comms;
               if jsonb_array_length(r.comms)>40 then r.comms:=r.comms-40;end if;
             end if;
             r.fleet:=jsonb_set(r.fleet,array[obj->>'ship'],boat);
           end if;
         elsif not blocked then
           damage:=48+case when exists(select 1 from jsonb_each(r.fleet) f where f.value->>'kind'='carrier' and f.value->>'zone'=regions->>dst and (f.value->>'ready')::numeric<=event_time and coalesce((f.value->>'hp')::int,100)>0 and not coalesce((f.value->>'sunk')::boolean,false) and world_match.allied_v6(r.teams,p,f.value->>'owner')) then 24 else 0 end;
           damage:=round(damage*hp/100)::int+world_match.stat40(r.campaign,p,'jet',0)*6;
           damage:=greatest(1,damage-6*coalesce((r.campaign->'cities'->place->>'airbase')::int,0));
           if exists(select from jsonb_each(r.field) a where a.value->>'owner'=defender and a.value->>'area'=dst and a.value->>'class'='aa' and (a.value->>'site')::int=idx) then damage:=damage/2;hp:=greatest(0,hp-14);end if;
           damage:=least(damage,greatest(0,defender_hp-1));
           defender_hp:=greatest(1,defender_hp-damage);held:=greatest(1,ceil(defender_hp/100)::int);
           result_text:='آسیب پادگان '||damage;
           r.cover:=r.cover||jsonb_build_object(place,jsonb_build_array(p,event_time+16));
           hp:=greatest(0,hp-6);
         end if;
       end if;
       if wing_id is not null then
         if hp=0 then result_text:='سقوط';squad:=squad||jsonb_build_object('ready',event_time);end if;
         r.wings:=jsonb_set(r.wings,array[wing_id],squad||jsonb_build_object('hp',hp,'result',result_text));
       end if;
       -- A naval target never changes control of its home port.
       if obj ? 'ship' then
         r.report:=jsonb_build_array(jsonb_build_array(p,dst,r.board->dst->>0,1,0,kind,result_text))||r.report;
         if jsonb_array_length(r.report)>10 then r.report:=r.report-10;end if;
         continue;
       end if;
     elsif world_match.allied_v6(r.teams,defender,p) then
       hp:=coalesce((obj->>'hp')::numeric,sent*100);
       if kind='landing' and world_match.power7(r.fleet,r.teams,p,regions->>dst,event_time)<0 then hp:=floor(hp/2);end if;
       defender_hp:=defender_hp+hp;held:=ceil(defender_hp/100)::int;
     else
       if kind='landing' and not (obj->>'fighting')::boolean then
         if world_match.power7(r.fleet,r.teams,p,regions->>dst,event_time)<0 then sent:=sent/2;end if;
         if world_match.allied_v6(r.teams,r.sea->dst->>0,r.board->dst->>0) and r.sea->dst->>2='escort' and (r.sea->dst->>1)::numeric>event_time then
           sent:=greatest(0,sent-ceil(sent*.5)::int);
         elsif not coalesce(world_match.allied_v6(r.teams,r.sea->dst->>0,p) and r.sea->dst->>2='blockade' and (r.sea->dst->>1)::numeric>event_time,false) then
           sent:=greatest(0,sent-1);
         end if;
       end if;
       hp:=coalesce((obj->>'hp')::numeric,sent*100);
       hp:=least(hp,sent*100);
       -- Nearby detachments defend the city once, then form part of its garrison.
       if not (obj->>'fighting')::boolean then
         defender_commanders:='[]'::jsonb;defense_skill:=0;
         arm:=case when kind='armor' then sent else coalesce((obj->>'tanks')::int,0) end;
         for uid,u in select key,value from jsonb_each(r.field) where value->>'area'=dst and value->>'owner'=defender and (value->>'due')::numeric<=event_time loop
           if (r.campaign is not null and coalesce((u->>'site')::int,0)=idx) or ((u->>'x')::numeric-(sites->dst->idx->>1)::numeric)^2+((u->>'y')::numeric-(sites->dst->idx->>2)::numeric)^2<=25 then
             if u ? 'commander' and u->>'commander' is not null then
               commander_id:=u->>'commander';
               if not (defender_commanders ? commander_id) then defender_commanders:=defender_commanders||jsonb_build_array(commander_id);end if;
               commander_data:=r.campaign #> array['armies',defender,commander_id];
               defense_skill:=greatest(defense_skill,coalesce((commander_data->'skills'->>'defense')::int,0));
             end if;
             held:=held+1;defender_hp:=defender_hp+coalesce((u->>'hp')::numeric,100);r.field:=r.field-uid;
             if u->>'kind'='at' and arm>0 then hp:=greatest(0,hp-45);arm:=arm-1;end if;
           end if;
         end loop;
       end if;
       support:=world_match.allied_v6(r.teams,r.cover->place->>0,p) and (r.cover->place->>1)::numeric>event_time;
       damage:=35+least(70,sent*5)+coalesce((obj->>'tanks')::int,0)*8+coalesce((obj->>'guns')::int,0)*10+case when kind='armor' then 18 else 0 end;
       if not (obj->>'fighting')::boolean then damage:=damage+coalesce((obj->>'guns')::int,0)*6;end if;
       defense_damage:=28+least(72,held*5)+least(20,arm*4);
       if r.campaign is not null then
         role40:=case when kind='armor' or (obj->>'tanks')::int>0 then 'tank' else 'rifle' end;
         damage:=greatest(5,damage+coalesce((obj->>'fire')::int,world_match.stat40(r.campaign,p,role40,0)*5)
          +case when r.campaign->'leaders'->p->>1='0' then 7 else 0 end
          -world_match.stat40(r.campaign,defender,'rifle',1)*3-8*coalesce((r.campaign->'cities'->place->>'fort')::int,0));
         defense_damage:=greatest(5,defense_damage-coalesce((obj->>'armor')::int,world_match.stat40(r.campaign,p,role40,1)*4)
          +case when r.campaign->'leaders'->defender->>1='1' then 8 else 0 end);
       end if;
       defense_damage:=greatest(5,defense_damage-defense_skill*5);
       if r.campaign->'stance'->>p='rush' then
         damage:=ceil(damage*1.25);defense_damage:=ceil(defense_damage*1.25);
       elsif r.campaign->'stance'->>p='careful' then
         damage:=ceil(damage*.84);defense_damage:=ceil(defense_damage*.75);
       end if;
       if support then defense_damage:=ceil(defense_damage*.72)::int;end if;
       if kind='landing' then defense_damage:=defense_damage+12;end if;
       defender_hp:=greatest(0,defender_hp-damage);
       hp:=greatest(0,hp-defense_damage);
       attacker_losses:=greatest(0,sent-ceil(hp/100)::int);
       defender_losses:=greatest(0,held-ceil(defender_hp/100)::int);
       sent:=ceil(hp/100)::int;held:=ceil(defender_hp/100)::int;
       if r.campaign is not null then
         r.campaign:=jsonb_set(r.campaign,'{casualties}',coalesce(r.campaign->'casualties','{}'::jsonb),true);
         if attacker_losses>0 then
           commander_data:=coalesce(r.campaign->'casualties'->p,'{}'::jsonb);
           commander_data:=commander_data||jsonb_build_object(
             'units',coalesce((commander_data->>'units')::int,0)+attacker_losses,
             'manpower',coalesce((commander_data->>'manpower')::int,0)+attacker_losses);
           r.campaign:=jsonb_set(r.campaign,array['casualties',p],commander_data,true);
           if r.campaign->'stocks'->p is not null then
             r.campaign:=jsonb_set(r.campaign,array['stocks',p,'manpower'],
               to_jsonb(greatest(0,coalesce((r.campaign->'stocks'->p->>'manpower')::int,0)-attacker_losses)),true);
           end if;
         end if;
         if defender_losses>0 and defender_before is not null and defender_before<>p then
           commander_data:=coalesce(r.campaign->'casualties'->defender_before,'{}'::jsonb);
           commander_data:=commander_data||jsonb_build_object(
             'units',coalesce((commander_data->>'units')::int,0)+defender_losses,
             'manpower',coalesce((commander_data->>'manpower')::int,0)+defender_losses);
           r.campaign:=jsonb_set(r.campaign,array['casualties',defender_before],commander_data,true);
           if r.campaign->'stocks'->defender_before is not null then
             r.campaign:=jsonb_set(r.campaign,array['stocks',defender_before,'manpower'],
               to_jsonb(greatest(0,coalesce((r.campaign->'stocks'->defender_before->>'manpower')::int,0)-defender_losses)),true);
           end if;
         end if;
         r.campaign:=world_match.award_commander_xp42(r.campaign,p,
           coalesce(obj->'commanders','[]'::jsonb),
           12+attacker_losses*2+case when held=0 and sent>0 then 18 else 0 end,
           held=0 and sent>0,attacker_losses);
         if defender_before is not null and defender_before<>p then
           r.campaign:=world_match.award_commander_xp42(r.campaign,defender_before,
             coalesce(defender_commanders,'[]'::jsonb),
             10+defender_losses*2+case when sent=0 and held>0 then 18 else 0 end,
             sent=0 and held>0,defender_losses);
         end if;
       end if;
       if held=0 and sent>0 then
         held:=sent;defender:=p;defender_hp:=hp;
         if idx=0 then
           if r.campaign is not null then r:=world_match.fall40(r,dst,p);end if;
           r.neutral:=r.neutral-dst;r.neutral_hp:=r.neutral_hp-dst;
           for uid,u in select key,value from jsonb_each(r.field) where value->>'area'=dst and value->>'owner'<>p loop r.field:=r.field-uid;end loop;
         else
           -- A regional foothold disrupts the opposing headquarters.
           if r.board ? dst and not world_match.allied_v6(r.teams,r.board->dst->>0,p) then
             garrison_hp:=coalesce((r.board->dst->>2)::numeric,(r.board->dst->>1)::numeric*100);
             r.board:=jsonb_set(r.board,array[dst],jsonb_build_array(r.board->dst->>0,greatest(1,(r.board->dst->>1)::int-3),greatest(100,garrison_hp-300)));
           elsif not(r.board ? dst) then
             r.neutral:=r.neutral||jsonb_build_object(dst,greatest(1,coalesce((r.neutral->>dst)::int,5)-2));
             r.neutral_hp:=r.neutral_hp||jsonb_build_object(dst,greatest(100,coalesce((r.neutral_hp->>dst)::numeric,coalesce((r.neutral->>dst)::int,5)*100)-200));
           end if;
         end if;
       elsif sent>0 then
         if obj ? 'roster' then
           select coalesce(jsonb_agg(value order by ordinality),'[]'::jsonb) into roster_survivors
           from jsonb_array_elements(obj->'roster') with ordinality as survivors(value,ordinality)
           where ordinality<=sent;
           obj:=obj||jsonb_build_object('roster',roster_survivors);
         end if;
         r.orders:=r.orders||jsonb_build_object(oid,obj||jsonb_build_object('units',sent,'hp',hp,'due',event_time+3,'fighting',true));
       else
         held:=greatest(1,held);defender_hp:=greatest(1,defender_hp);
       end if;
     end if;
     if idx>0 then r.zones:=r.zones||jsonb_build_object(place,jsonb_build_array(defender,held,defender_hp));
     elsif defender is null then
       r.neutral:=r.neutral||jsonb_build_object(dst,held);
       r.neutral_hp:=r.neutral_hp||jsonb_build_object(dst,defender_hp);
     else
       r.board:=r.board||jsonb_build_object(dst,jsonb_build_array(defender,held,defender_hp));
       r.neutral_hp:=r.neutral_hp-dst;
     end if;
     if attacker_losses>0 or defender_losses>0 or not(r.orders ? oid) then
       r.report:=jsonb_build_array(jsonb_build_array(p,dst,defender_before,(obj->>'initial')::int,idx,kind,null,attacker_losses,defender_losses))||r.report;
       if jsonb_array_length(r.report)>10 then r.report:=r.report-10;end if;
     end if;
     select count(distinct coalesce(r.teams->>side,side)) into total from (
       select value->>0 side from jsonb_each(r.board) union all select value->>0 from jsonb_each(r.zones) union all select value->>'owner' from jsonb_each(r.orders) where value->>'kind' in ('order','armor','landing')
     ) sides;
     select min(value->>0) into r.winner from jsonb_each(r.board) group by coalesce(r.teams->(value->>0),value->0) having count(*)>=r.goal or total=1 limit 1;
     if r.winner is not null then r.rate:=0;exit;end if;
   end loop;
   r.turn:=1+floor(r.elapsed/24)::int;
 end if;
 if action in ('offer','accept','canceldeal','stance','construct','train','design','policy','market','declare','truce','tradepact','alliance','template','commander','marshal','upgrade','stage','muster','march','assault','return','build','sail','speed','order','recall','strike','patrol','raid','service','armor','blockade','escort','landing') and r.turn=0 then raise exception 'waiting';end if;
 if r.winner is null then
   if action='stage' and (city is null or destination is null) then raise exception 'invalid';end if;
   if r.campaign->'subjects' ? me and action not in ('poll','join','chat','radio','transfer','speed','signal','ping') then raise exception 'subject';end if;
   if action in ('offer','accept','canceldeal','stance','construct','train','design','policy','market','declare','truce','tradepact','alliance','template','commander','marshal','upgrade','rail','trainset','dispatch') then
     r:=world_match.manage40(r,me,action,origin,destination,amount,city,tanks,guns);
   elsif action='muster' then
     if origin is null or r.board->origin->>0 is distinct from me or not(sites ? origin) or destination is null or destination not in ('rifle','tank','at') or amount is null or amount not between 1 and 8 or amount>=(r.board->origin->>1)::int then raise exception 'invalid';end if;
     if (select count(*) from jsonb_each(r.field) where value->>'owner'=me)+amount+(select coalesce(sum((value->>'n')::int),0) from jsonb_each(r.campaign->'jobs') where value->>'owner'=me and value->>'act'='train')>48 then raise exception 'fieldlimit';end if;
     cost:=amount*case destination when 'tank' then 2 when 'at' then 1 else 0 end;
     if cost>(r.fuel->>me)::int then raise exception 'fuel';end if;
     r.fuel:=jsonb_set(r.fuel,array[me],to_jsonb((r.fuel->>me)::int-cost));
     garrison_hp:=coalesce((r.board->origin->>2)::numeric,(r.board->origin->>1)::numeric*100);
     sent_hp:=round(garrison_hp*amount/greatest(1,(r.board->origin->>1)::int));
     r.board:=jsonb_set(r.board,array[origin],jsonb_build_array(me,(r.board->origin->>1)::int-amount,greatest(0,garrison_hp-sent_hp)));
     for idx in 1..amount loop
       r.field:=r.field||jsonb_build_object(gen_random_uuid()::text,jsonb_build_object('owner',me,'kind',destination,'area',origin,'x',(sites->origin->0->>1)::numeric,'y',(sites->origin->0->>2)::numeric,'hp',round(sent_hp/amount),'supply',100,'start',r.elapsed,'due',r.elapsed));
     end loop;
   elsif action='assign' then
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
   elsif action in ('stage','march','assault','return') then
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
         r.field:=jsonb_set(r.field,array[uid],u||jsonb_build_object('area',case when action='stage' then u->>'area' else destination end,'site',case when action='stage' then coalesce((u->>'site')::int,0) else city end,'x0',u->'x','y0',u->'y','x',tanks/1000.0,'y',guns/1000.0,'start',r.elapsed,'due',r.elapsed+travel));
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
       ax:=ax/sent;ay:=ay/sent;
       dx:=ax-(sites->destination->city->>1)::numeric;dy:=ay-(sites->destination->city->>2)::numeric;
       travel:=greatest(1,5+coalesce(ceil(sqrt(dx*dx+dy*dy)/case when arm=sent then 5 else 3 end)::int,14)
         -floor(logistics_bonus/greatest(1,sent))::int);
       r.orders:=r.orders||jsonb_build_object(gen_random_uuid()::text,jsonb_build_object('src',src,'dst',destination,'owner',me,'units',sent,'initial',sent,'start',r.elapsed,'due',r.elapsed+travel,'tanks',arm,'guns',0,'hp',hp,'fighting',false,'kind','order','city',city,'base',coalesce(loc,0),'fire',bonus/sent,'armor',tech/sent,'roster',types,'commanders',commander_ids,'x',ax,'y',ay));
     end if;
   elsif action='build' then
     if origin is null or not(regions ? origin) or r.board->origin->>0 is distinct from me then raise exception 'yard';end if;
     if destination is null or destination not in ('dock','cargo','sub','war','carrier') or amount is null or amount not between 0 and 2 then raise exception 'invalid';end if;
     if (select count(*) from jsonb_each(r.fleet) where value->>'owner'=me and coalesce((value->>'hp')::int,100)>0 and not coalesce((value->>'sunk')::boolean,false))>=24 then raise exception 'shiplimit';end if;
     if destination='dock' and exists(select 1 from jsonb_each(r.fleet) where value->>'owner'=me and value->>'kind'='dock' and value->>'port'=origin and coalesce((value->>'hp')::int,100)>0 and not coalesce((value->>'sunk')::boolean,false)) then raise exception 'dock';end if;
     cost:=case destination when 'dock' then 18 when 'cargo' then 12 when 'sub' then 24 when 'war' then 20 else 48 end;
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
     if fuel_cost>0 then r.fuel:=jsonb_set(r.fuel,array[me],to_jsonb((r.fuel->>me)::int-fuel_cost),true);end if;
     r.fleet:=r.fleet||jsonb_build_object(gen_random_uuid()::text,jsonb_build_object('owner',me,'port',origin,'kind',destination,'capt',amount,'hp',100,'fire',world_match.stat40(r.campaign,me,'ship',0),'armor',world_match.stat40(r.campaign,me,'ship',1),'engine',world_match.stat40(r.campaign,me,'ship',2),'ready',r.elapsed+greatest(4,cost-coalesce((r.campaign->'cities'->(origin||':'||(select split_part(id,':',2) from world_match.front40 where beach and split_part(id,':',1)=origin order by coalesce((r.campaign->'cities'->id->>'dockyard')::int,0) desc limit 1))->>'dockyard')::int,0)*3),'zone',-1));
   elsif action='sail' then
     boat:=r.fleet->destination;
     if boat->>'owner' is distinct from me or coalesce((boat->>'hp')::int,100)<=0 or coalesce((boat->>'sunk')::boolean,false) or boat->>'kind' not in ('sub','war','carrier') or city is null or city<0 or city>=jsonb_array_length(waters) or (boat->>'ready')::numeric>r.elapsed or city=(boat->>'zone')::int then raise exception 'ship';end if;
     cell:=case when boat->>'zone'='-1' then coasts->(boat->>'port') else waters->((boat->>'zone')::int) end;
     dx:=abs((cell->>1)::numeric-(waters->city->>1)::numeric);
     dy:=abs((cell->>2)::numeric-(waters->city->>2)::numeric);
     travel:=3+ceil(world_match.distance40(case when boat->>'zone'='-1' then boat->>'port' else boat->>'zone' end,city::text)::numeric/
       ((case when boat->>'capt'='0' then 18 else 12 end)+coalesce((boat->>'engine')::int,0)))::int;
     if (r.fuel->>me)::int<4 then raise exception 'fuel';end if;
     r.fuel:=r.fuel||jsonb_build_object(me,(r.fuel->>me)::int-4);
     r.fleet:=jsonb_set(r.fleet,array[destination],boat||jsonb_build_object('zone',city,'fromZone',boat->'zone','ready',r.elapsed+travel,'start',r.elapsed,'x',cell->1,'y',cell->2));
   elsif action='speed' then
     if r.host<>me or amount is null or amount not in (0,1,2,4) then raise exception 'invalid';end if;
     r.rate:=amount;
   elsif action in ('order','strike','patrol','raid','armor','blockade','escort','landing') then
     if action='landing' then
       select key,value into ship_id,boat from jsonb_each(r.fleet) where value->>'owner'=me and value->>'kind'='cargo' and value->>'port'=origin and coalesce((value->>'hp')::int,100)>0 and not coalesce((value->>'sunk')::boolean,false) and (value->>'ready')::numeric<=r.elapsed and (amount<=12 or (value->>'capt'='2' and amount<=18)) order by value->>'capt' limit 1;
       if ship_id is null then raise exception 'transport';end if;
     end if;
     perform world_match.check40(r,me,action,origin||':'||base,case when action='raid' then destination else destination||':'||case when action='blockade' then 0 else city end end);
     r:=world_match.deploy_v8(r,me,action,origin,destination,amount,city,base,tanks,guns,sites,coasts,allowed);
     if action='landing' then
       select max((value->>'due')::numeric) into nowday from jsonb_each(r.orders) where value->>'owner'=me and value->>'kind'='landing' and (value->>'start')::numeric=r.elapsed;
       r.fleet:=jsonb_set(r.fleet,array[ship_id,'ready'],to_jsonb(nowday*2-r.elapsed));
     end if;
   elsif action='aircraft' then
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
     if amount is null or amount not between 1 and 6 then raise exception 'wing';end if;
     wing_id:=me||':'||amount; squad:=r.wings->wing_id;
     if squad is null or (squad->>'ready')::numeric>r.elapsed or (squad->>'hp')::int>=100 then raise exception 'wing';end if;
     if (r.money->>me)::int<12 then raise exception 'cash';end if;
     r.money:=r.money||jsonb_build_object(me,(r.money->>me)::int-12);
     r.wings:=jsonb_set(r.wings,array[wing_id],jsonb_build_object('hp',100,'fuel',100,'ready',r.elapsed+16,'result','تعمیر'));
   elsif action='recall' then
     obj:=r.orders->destination;src:=obj->>'src';idx:=(obj->>'base')::int;place:=src||':'||idx;
     cell:=case when idx=0 then r.board->src else r.zones->place end;
     if (obj->>'owner') is distinct from me or (obj->>'fighting')::boolean or cell->>0 is distinct from me then raise exception 'late';end if;
     if obj->>'kind' in ('order','armor','landing') then
       garrison_hp:=coalesce((cell->>2)::numeric,(cell->>1)::numeric*100);
       sent_hp:=coalesce((obj->>'hp')::numeric,(obj->>'units')::numeric*100);
       if idx=0 then r.board:=jsonb_set(r.board,array[src],jsonb_build_array(me,(cell->>1)::int+(obj->>'units')::int,garrison_hp+sent_hp));
       else r.zones:=jsonb_set(r.zones,array[place],jsonb_build_array(me,(cell->>1)::int+(obj->>'units')::int,garrison_hp+sent_hp));end if;
     end if;
     if obj ? 'wing' then
       wing_id:=obj->>'wing';
       r.wings:=jsonb_set(r.wings,array[wing_id],(r.wings->wing_id)||jsonb_build_object(
         'ready',r.elapsed+greatest(1,r.elapsed-(obj->>'start')::numeric),'result','فراخوان','arrival',null));
     end if;
     r.orders:=r.orders-destination;
   end if;
 end if;
 r.campaign:=world_match.normalize_armies42(r.campaign,r.players);
 update world_match.field_rooms set campaign=r.campaign,wings=r.wings,field=r.field,fleet=r.fleet,money=r.money,teams=r.teams,bots=r.bots,goal=r.goal,next_plan=r.next_plan,prepared=r.prepared,comms=r.comms,updated=stamp,opened=r.opened,turn=r.turn,players=r.players,keys=r.keys,
 board=r.board,orders=r.orders,report=r.report,winner=r.winner,rate=r.rate,elapsed=r.elapsed,host=r.host,seen=r.seen,neutral=r.neutral,neutral_hp=r.neutral_hp,sea=r.sea,zones=r.zones,cover=r.cover,fuel=r.fuel where code=r.code;
 return jsonb_build_object('campaign',r.campaign,'fronts',world_match.fronts42(r,me),'wings',r.wings,'field',r.field,'fleet',r.fleet,'money',r.money->me,'serverTime',extract(epoch from stamp),'teams',r.teams,'bots',r.bots,'goal',r.goal,
 'comms',coalesce((select jsonb_agg(msg order by n) from jsonb_array_elements(r.comms) with ordinality as messages(msg,n)
   where msg->>4 is null or msg->>4=r.teams->>me),'[]'::jsonb),'ready',r.prepared,'pin',r.code,'me',me,'players',r.players,'turn',r.turn,'board',r.board,
 'report',r.report,'winner',r.winner,'elapsed',r.elapsed,'rate',r.rate,'host',r.host,'moves',r.orders,'neutral',r.neutral,'neutralHp',r.neutral_hp,
 'sea',r.sea,'zones',r.zones,'cover',r.cover,'fuel',(r.fuel->>me)::int,'online',array(select key from jsonb_each_text(r.seen) where extract(epoch from stamp)-value::numeric<20));
end $function$;