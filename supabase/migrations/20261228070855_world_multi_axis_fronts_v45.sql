-- Multi-axis front management. Ordinary attack and defense plans keep v44 behavior.
-- Server-owned assignments and readiness. One wave per axis, then hold or regroup.
create or replace function world_match.axes45(r world_match.field_rooms,p text,slot text,sites jsonb,coasts jsonb,allowed text[])
returns world_match.field_rooms language plpgsql set search_path='' as $function$
declare
 op jsonb:=r.campaign->'operations'->p->slot;
 axes jsonb:=op->'axes'; total int:=jsonb_array_length(axes); a jsonb; i int; j int;
 allocations jsonb:='{}'; loads int[]:=array_fill(0,array[total]); uid text; u jsonb;
 src text; dst text; here text; routes jsonb; next_key text; state text; err text;
 ready jsonb; squad jsonb; previous jsonb; staged int; supply int; count_units int;
 reserve_count int:=(op->>'reserve')::int; since numeric; bonus int; oid text; live jsonb;
 moving boolean; isolated boolean; advancing boolean:=false; finished int:=0;
 low boolean; foe text; hold_count int:=0; attack_size int; departure jsonb;
begin
 -- Retain assignments when other units leave the line. Recruits fill the smallest sector.
 for uid,u in select key,value from jsonb_each(r.field) where value->>'owner'=p
   and op->'officers' ? (value->>'commander') order by key loop
   i:=(op->'allocations'->>uid)::int;
   if i between 0 and total-1 then
     allocations:=allocations||jsonb_build_object(uid,i);loads[i+1]:=loads[i+1]+1;
   end if;
 end loop;
 for uid,u in select key,value from jsonb_each(r.field) where value->>'owner'=p
   and op->'officers' ? (value->>'commander') and not (allocations ? key)
   order by value->>'brigade',value->>'commander',key loop
   i:=null;
   for j in 0..total-1 loop
     if axes->j ? 'sent' or world_match.owner40(r,axes->j->>'src')<>p or world_match.owner40(r,axes->j->>'dst')=p then continue;end if;
     if i is null or loads[j+1]<loads[i+1] then i:=j;end if;
   end loop;
   if i is null then exit;end if;
   allocations:=allocations||jsonb_build_object(uid,i);loads[i+1]:=loads[i+1]+1;
 end loop;
 for i in 0..total-1 loop
   a:=axes->i;src:=a->>'src';dst:=a->>'dst';foe:=world_match.owner40(r,dst);
   previous:=a->'readyIds';ready:='[]';supply:=0;staged:=0;low:=false;moving:=false;isolated:=false;
   since:=null;bonus:=0;routes:=null;state:=null;
   live:=r.orders->(a->>'sent');
   if live is not null then
     state:='battle';advancing:=true;
   elsif foe=p then state:='complete';finished:=finished+1;
   elsif world_match.owner40(r,src)<>p then state:='lost';
   elsif world_match.allied_v6(r.teams,p,foe) or foe<>op->>'foe' then state:='changed';
   elsif a ? 'sent' then state:='regroup';
   else
     for uid in select key from jsonb_each_text(allocations) where value=i::text order by key loop
       u:=r.field->uid;
       if (u->>'due')::numeric>r.elapsed then moving:=true;continue;end if;
       here:=(u->>'area')||':'||coalesce(u->>'site','0');
       if here=src and u->>'staged'=dst then
         ready:=ready||jsonb_build_array(uid);staged:=staged+1;
         supply:=supply+coalesce((u->>'supply')::int,100);
         low:=low or coalesce((u->>'supply')::int,100)<15;
         continue;
       end if;
       if here=src then next_key:=dst;
       else
         if routes is null then routes:=world_match.routes44(r,p,src);end if;
         next_key:=routes->>here;
         if next_key is null then isolated:=true;continue;end if;
       end if;
       begin
         r:=world_match.move44(r,p,case when here=src then 'stage' else 'march' end,
          jsonb_build_array(uid)::text,split_part(next_key,':',1),split_part(next_key,':',2)::int,0,0,sites,coasts,allowed);
         moving:=true;
       exception when raise_exception then
         if sqlerrm not in ('sea_required','adjacent','target','choose','invalid') then raise;end if;
         isolated:=true;
       end;
     end loop;
     if moving then state:='moving';
     elsif isolated then state:='isolated';
     elsif staged=0 then state:='empty';
     elsif low then state:='supply';
     else
       since:=case when previous=ready then coalesce((a->>'since')::numeric,r.elapsed) else r.elapsed end;
       bonus:=least(30,5*floor((r.elapsed-since)/4)::int);
       attack_size:=least(8,staged-reserve_count);
       if attack_size<=0 then state:='reserve';
       elsif not (op->>'execute')::boolean then state:='holding';hold_count:=hold_count+1;
       elsif r.elapsed<since+(op->>'prepare')::int then state:='preparing';
       else
         -- Healthier units lead. The remaining troops screen their own city.
         select jsonb_agg(id order by id) into squad from
           (select value id from jsonb_array_elements_text(ready)
            order by coalesce((r.field->value->>'hp')::numeric,100) desc,value limit attack_size) q;
         begin
           departure:=r.orders;
           r:=world_match.move44(r,p,'assault',squad::text,split_part(dst,':',1),split_part(dst,':',2)::int,0,0,sites,coasts,allowed);
           select key,value into strict oid,live from jsonb_each(r.orders) where not (departure ? key);
           -- Use the existing supply multiplier after applying the planning increment.
           live:=live||jsonb_build_object('planning',bonus,'axis',i+1,
              'fire',coalesce((live->>'fire')::int,0)+bonus);
           r.orders:=jsonb_set(r.orders,array[oid],live);
           a:=a||jsonb_build_object('sent',oid,'bonus',bonus,'committed',attack_size);
           state:='battle';advancing:=true;
         exception when raise_exception then
           err:=sqlerrm;
           if err not in ('declare','countdown','foothold','limit','adjacent','choose','sea_required','target','invalid','samebase') then raise;end if;
           state:=err;
         end;
       end if;
     end if;
   end if;
   if a ? 'sent' then
     a:=a||jsonb_build_object('status',state,'remaining',coalesce((live->>'units')::int,0),
        'power',coalesce((live->>'effectiveness')::int,(a->>'power')::int,100),'fighting',coalesce((live->>'fighting')::boolean,false));
   else
     a:=a||jsonb_build_object('status',state,'since',since,'bonus',bonus,'readyIds',ready,'count',loads[i+1],
          'stock',case when staged>0 then supply/staged else 0 end);
   end if;
   axes:=jsonb_set(axes,array[i::text],a);
 end loop;
 op:=op||jsonb_build_object('axes',axes,'allocations',allocations,'active',finished<total,
   'status',case when finished=total then 'complete' when advancing then 'battle'
   when hold_count=total then 'holding' else 'front' end);
 r.campaign:=jsonb_set(r.campaign,array['operations',p,slot],op);
 return r;
end $function$;
revoke all on function world_match.axes45(world_match.field_rooms,text,text,jsonb,jsonb,text[]) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION world_match.corps44(r world_match.field_rooms, p text, slot text, payload text)
 RETURNS world_match.field_rooms
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
 axes jsonb; clean jsonb:='[]'; a jsonb; src text; dst text; foe text;
 plans jsonb:=coalesce(r.campaign->'operations','{}');
 mine jsonb:=coalesce(plans->p,'{}');
 op jsonb; officers jsonb; path jsonb; k text; prev text; label text; mode text;
begin
 if r.turn=0 or r.campaign is null or slot is null or slot not in ('1','2','3','4')
    or payload is null or length(payload)>1500 then raise exception 'plan44';end if;
 op:=payload::jsonb; mode:=op->>'mode';
 if mode='delete' then mine:=mine-slot;
 elsif mode in ('launch','standby') then
   if not coalesce((mine->slot ? 'axes') and (mine->slot->>'active')::boolean,false) then raise exception 'plan44';end if;
   mine:=jsonb_set(mine,array[slot,'execute'],to_jsonb(mode='launch'));
 elsif mode in ('pause','resume') then
   if not(mine ? slot) then raise exception 'plan44';end if;
   if mine->slot ? 'axes' then
     mine:=jsonb_set(mine,array[slot,'execute'],'false');
     select jsonb_agg((value-'since'-'readyIds')||jsonb_build_object('bonus',case when value ? 'sent' then (value->>'bonus')::int else 0 end) order by ordinality)
     into clean from jsonb_array_elements(mine->slot->'axes') with ordinality;
     mine:=jsonb_set(mine,array[slot,'axes'],clean);
   end if;
   mine:=jsonb_set(mine,array[slot],(mine->slot)||jsonb_build_object('active',mode='resume',
     'status',case when mode='resume' then 'ready' else 'paused' end));
 else
   officers:=op->'officers';path:=op->'path';label:=trim(op->>'name');
   if mode='front' then
     axes:=op->'axes';
     if jsonb_typeof(axes) is distinct from 'array' or coalesce(op->>'reserve','') not in ('0','1','2')
       or coalesce(op->>'prepare','') not in ('0','12','24') then raise exception 'plan44';end if;
     if jsonb_array_length(axes) not between 1 and 4 then raise exception 'plan44';end if;
     for a in select value from jsonb_array_elements(axes) loop
       src:=a->>'src';dst:=a->>'dst';
       if src is null or dst is null or world_match.owner40(r,src) is distinct from p
          or not exists(select from world_match.front40 f where f.id=src and f.edges ? dst)
          or exists(select from jsonb_array_elements(clean) x where x->>'dst'=dst) then raise exception 'adjacent';end if;
       foe:=coalesce(foe,world_match.owner40(r,dst));
       if world_match.allied_v6(r.teams,p,foe) or world_match.owner40(r,dst)<>foe then raise exception 'target45';end if;
       clean:=clean||jsonb_build_array(jsonb_build_object('src',src,'dst',dst,'status','ready'));
     end loop;
     -- Existing defensive combat and fallback handling apply to the reserve.
     path:=jsonb_build_array(clean->0->>'src');mode:='defend';
   end if;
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
   if axes is not null then
     if exists(select from jsonb_each(r.orders) where value->>'owner'=p and
       value->'commanders' ?| array(select jsonb_array_elements_text(officers))) then raise exception 'engaged45';end if;
     mine:=jsonb_set(mine,array[slot],(mine->slot)||jsonb_build_object('axes',clean,'foe',foe,
       'prepare',(op->>'prepare')::int,'reserve',(op->>'reserve')::int,'execute',false));
   end if;
 end if;
 r.campaign:=jsonb_set(r.campaign,'{operations}',jsonb_set(plans,array[p],mine));
 return r;
end $function$
;
CREATE OR REPLACE FUNCTION world_match.staff44(r world_match.field_rooms, sites jsonb, coasts jsonb, allowed text[])
 RETURNS world_match.field_rooms
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare p text; slot text; op jsonb; path jsonb; officers jsonb; step int; src text; dst text;
 k text; u jsonb; here text; waypoint text; routes jsonb; state text; act text;
 groups jsonb; ready jsonb; ids jsonb; moving boolean; isolated boolean; low boolean; err text;
begin
 for p in select jsonb_object_keys(r.campaign->'operations') loop
  if r.campaign->'subjects' ? p then continue;end if;
  for slot,op in select key,value from jsonb_each(r.campaign->'operations'->p)
    where (value->>'active')::boolean order by key loop
   if op ? 'axes' then
     r:=world_match.axes45(r,p,slot,sites,coasts,allowed);
     continue;
   end if;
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
end $function$
;