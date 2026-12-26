CREATE OR REPLACE FUNCTION world_match.manage40(r world_match.field_rooms, p text, act text, src text, dst text, n integer, i integer, a integer, b integer)
 RETURNS world_match.field_rooms
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare c jsonb:=r.campaign; k text; v jsonb; price int:=0; cost int; kind text; lvl int; cash int:=(r.money->>p)::int;
 res jsonb; amt int; foe text; t text; unit_count int; j int; x jsonb; step int; stock int; fuel_cost int:=0; aluminum_cost int:=0;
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
     price:=('{"factory":18,"power":12,"farm":10,"city":20,"road":9,"fort":14,"security":8,"tax":8,"industry":22,"airbase":18,"dockyard":24}'::jsonb->>dst)::int;
     if price is null or (dst='dockyard' and not exists(select from world_match.front40 where id=k and beach)) then raise exception 'site';end if;
     lvl:=coalesce((c->'cities'->k->>dst)::int,0);
     if lvl>=3 then raise exception 'maxlevel';end if;
     price:=price+lvl*5;step:=price;
     if (res->>'steel')::int<4 or (res->>'coal')::int<2 then raise exception 'stock';end if;
     res:=res||jsonb_build_object('steel',(res->>'steel')::int-4,'coal',(res->>'coal')::int-2);
   end if;
   c:=jsonb_set(c,array['jobs',k],jsonb_build_object('act',act,'owner',p,'kind',dst,'n',n,'start',r.elapsed,'due',r.elapsed+greatest(3,step-coalesce((c->'cities'->k->>'road')::int,0)*2)));
 else raise exception 'invalid';end if;
 if cash<price then raise exception 'cash';end if;
 r.money:=jsonb_set(r.money,array[p],to_jsonb(least(500,cash-price)));
 r.campaign:=jsonb_set(c,array['stocks',p],res);
 return r;
end $function$
