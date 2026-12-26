create or replace function world_match.bot40(r world_match.field_rooms,p text,sites jsonb,coasts jsonb,allowed text[])
returns world_match.field_rooms language plpgsql set search_path='' as $$
declare f record; foe text; k text; src text; dst text; d int; b int; cargo text; until40 numeric; units40 int;
begin
 if r.campaign->'subjects' ? p or (select count(*) from jsonb_each(r.orders) where value->>'owner'=p)>=5 then return r;end if;
 for f in
   with bases as (select key||':0' id,(value->>1)::int n from jsonb_each(r.board) where value->>0=p
   union all select key,(value->>1)::int from jsonb_each(r.zones) where value->>0=p)
   select q.id,q.n,e from bases q join world_match.front40 h on h.id=q.id cross join lateral jsonb_object_keys(h.edges) e
   where q.n>=9 and not world_match.allied_v6(r.teams,p,world_match.owner40(r,e))
   order by (r.campaign->'wars' ? world_match.pair40(p,world_match.owner40(r,e))) desc, q.n desc, e
 loop
   foe:=world_match.owner40(r,f.e); k:=world_match.pair40(p,foe);
   src:=split_part(f.id,':',1);dst:=split_part(f.e,':',1);d:=split_part(f.e,':',2)::int;b:=split_part(f.id,':',2)::int;
   if not(r.campaign->'wars' ? k) then
    if coalesce((r.campaign->'peace'->>k)::numeric,0)>r.elapsed then continue;end if;
    r.campaign:=jsonb_set(r.campaign,array['wars',k],to_jsonb(r.elapsed+24)); return r;
   end if;
   if (r.campaign->'wars'->>k)::numeric>r.elapsed then return r;end if;
   begin
    perform world_match.check40(r,p,'order',f.id,f.e);
    return world_match.deploy_v8(r,p,'order',src,dst,f.n-3,d,b,0,0,sites,coasts,allowed);
   exception when raise_exception then continue;
   end;
 end loop;
 -- A landlocked capital must first supply its own border cities. Move one edge
 -- per order so bots use the same adjacent districts as a human commander.
 for f in
   with recursive bases as (
     select key||':0' id,(value->>1)::int n from jsonb_each(r.board) where value->>0=p
     union all select key,(value->>1)::int from jsonb_each(r.zones) where value->>0=p
   ), routes as (
     select id,n,array[id] steps from bases where n>=13
     union all
     select q.id,q.n,q.steps||e from routes q
      join world_match.front40 h on h.id=q.steps[cardinality(q.steps)]
      cross join lateral jsonb_object_keys(h.edges) e
      where cardinality(q.steps)<5 and not e=any(q.steps)
       and split_part(e,':',1)=split_part(q.id,':',1) and world_match.owner40(r,e)=p
   )
   select q.id,q.n,q.steps[2] target from routes q
     join world_match.front40 h on h.id=q.steps[cardinality(q.steps)]
     where cardinality(q.steps)>1 and exists (
       select from jsonb_object_keys(h.edges) e
        where not world_match.allied_v6(r.teams,p,world_match.owner40(r,e)))
     order by cardinality(q.steps),q.n desc,q.steps limit 1
 loop
   src:=split_part(f.id,':',1);b:=split_part(f.id,':',2)::int;d:=split_part(f.target,':',2)::int;
   return world_match.deploy_v8(r,p,'order',src,src,f.n-5,d,b,0,0,sites,coasts,allowed);
 end loop;
 -- Isolated island starts need a transport and a reachable coast.
 if not exists(select from world_match.front40 h cross join lateral jsonb_object_keys(h.edges) e
   where split_part(h.id,':',1)=p and split_part(e,':',1)<>p)
    and (r.board->p->>1)::int>=14 and (r.fuel->>p)::int>=9 then
   select key into cargo from jsonb_each(r.fleet) where value->>'owner'=p and value->>'kind'='cargo'
    and value->>'port'=p and (value->>'ready')::numeric<=r.elapsed and (value->>'hp')::int>0 limit 1;
   if cargo is null then return r;end if;
   for f in select h.id,split_part(h.id,':',1) country from world_match.front40 h
     where h.beach and not world_match.allied_v6(r.teams,p,world_match.owner40(r,h.id))
       and split_part(h.id,':',1)<>p
     order by (r.campaign->'wars' ? world_match.pair40(p,world_match.owner40(r,h.id))) desc,
       ((sites->p->0->>1)::numeric-(sites->split_part(h.id,':',1)->0->>1)::numeric)^2+
       ((sites->p->0->>2)::numeric-(sites->split_part(h.id,':',1)->0->>2)::numeric)^2,
       (split_part(h.id,':',2)='0'),h.id limit 28
   loop
    begin
     perform world_match.distance40(p,f.country);
     foe:=world_match.owner40(r,f.id);k:=world_match.pair40(p,foe);
     if not(r.campaign->'wars' ? k) then
       if coalesce((r.campaign->'peace'->>k)::numeric,0)>r.elapsed then continue;end if;
       r.campaign:=jsonb_set(r.campaign,array['wars',k],to_jsonb(r.elapsed+24)); return r;
     end if;
     if (r.campaign->'wars'->>k)::numeric>r.elapsed then return r;end if;
     perform world_match.check40(r,p,'landing',p||':0',f.id);
     d:=split_part(f.id,':',2)::int;
     r:=world_match.deploy_v8(r,p,'landing',p,f.country,12,d,0,0,0,sites,coasts,allowed);
     select max((value->>'due')::numeric) into until40 from jsonb_each(r.orders) where value->>'owner'=p and value->>'kind'='landing';
     r.fleet:=jsonb_set(r.fleet,array[cargo,'ready'],to_jsonb(2*until40-r.elapsed));
     return r;
    exception when raise_exception then continue;
    end;
   end loop;
 end if;
 return r;
end $$;;
