do $field$
declare
  f text;
  old_text text;
  new_text text;
begin
select pg_get_functiondef(p.oid) into f
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname='world_field_v8';

  old_text := $old$hp numeric; defender_hp numeric; damage int; defense_damage int; garrison_hp numeric; sent_hp numeric;$old$;
  new_text := $new$hp numeric; defender_hp numeric; damage int; defense_damage int; garrison_hp numeric; sent_hp numeric;
  attacker_losses int; defender_losses int; defense_skill int; logistics_bonus int;
  commander_ids jsonb; defender_commanders jsonb; commander_id text; commander_data jsonb; defender_before text; roster_survivors jsonb;$new$;
  if position(old_text in f)=0 then raise exception 'world_field_v8 declaration anchor missing'; end if;
  f:=replace(f,old_text,new_text);

  old_text := $old$if action in ('offer','accept','canceldeal','stance','construct','train','design','policy','market','declare','truce','tradepact','alliance','template','commander','stage','muster','march','assault','return','build','sail','speed','order','recall','strike','patrol','raid','service','armor','blockade','escort','landing') and r.turn=0 then raise exception 'waiting';end if;$old$;
  new_text := $new$if action in ('offer','accept','canceldeal','stance','construct','train','design','policy','market','declare','truce','tradepact','alliance','template','commander','marshal','upgrade','stage','muster','march','assault','return','build','sail','speed','order','recall','strike','patrol','raid','service','armor','blockade','escort','landing') and r.turn=0 then raise exception 'waiting';end if;$new$;
  if position(old_text in f)=0 then raise exception 'world_field_v8 first action allowlist anchor missing'; end if;
  f:=replace(f,old_text,new_text);

  old_text := $old$if action in ('offer','accept','canceldeal','stance','construct','train','design','policy','market','declare','truce','tradepact','alliance','template','commander','marshal') then$new$;
  new_text := $new$if action in ('offer','accept','canceldeal','stance','construct','train','design','policy','market','declare','truce','tradepact','alliance','template','commander','marshal','upgrade') then$new$;
  if position(old_text in f)=0 then raise exception 'world_field_v8 manage40 dispatch anchor missing'; end if;
  f:=replace(f,old_text,new_text);

  old_text := $old$bonus:=0;tech:=0;loc:=null;types:='[]';arm:=0;ax:=0;ay:=0;src:=null;hp:=0;$old$;
  new_text := $new$bonus:=0;tech:=0;loc:=null;types:='[]';arm:=0;ax:=0;ay:=0;src:=null;hp:=0;
     commander_ids:='[]'::jsonb;logistics_bonus:=0;$new$;
  if position(old_text in f)=0 then raise exception 'assault initialization anchor missing'; end if;
  f:=replace(f,old_text,new_text);

  old_text := $old$           loc:=coalesce((u->>'site')::int,0);
           bonus:=bonus+world_match.stat40(r.campaign,me,role40,0)*5+case role40 when 'guns' then 24 when 'mechanized' then 12 else 0 end;
           tech:=tech+world_match.stat40(r.campaign,me,role40,1)*4;$old$;
  new_text := $new$           loc:=coalesce((u->>'site')::int,0);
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
           tech:=tech+world_match.stat40(r.campaign,me,role40,1)*4;$new$;
  if position(old_text in f)=0 then raise exception 'commander combat bonus anchor missing'; end if;
  f:=replace(f,old_text,new_text);

  old_text := $old$travel:=greatest(1,travel-world_match.stat40(r.campaign,me,role40,2)-case when role40='mechanized' then 2 else 0 end);$old$;
  new_text := $new$commander_data:=case when u ? 'commander' then r.campaign #> array['armies',me,u->>'commander'] else null end;
         travel:=greatest(1,travel-world_match.stat40(r.campaign,me,role40,2)
           -case when role40='mechanized' then 2 else 0 end
           -coalesce((commander_data->'skills'->>'logistics')::int,0));$new$;
  if position(old_text in f)=0 then raise exception 'commander march logistics anchor missing'; end if;
  f:=replace(f,old_text,new_text);

  old_text := $old$travel:=5+coalesce(ceil(sqrt(dx*dx+dy*dy)/case when arm=sent then 5 else 3 end)::int,14);$old$;
  new_text := $new$travel:=greatest(1,5+coalesce(ceil(sqrt(dx*dx+dy*dy)/case when arm=sent then 5 else 3 end)::int,14)
         -floor(logistics_bonus/greatest(1,sent))::int);$new$;
  if position(old_text in f)=0 then raise exception 'commander assault logistics anchor missing'; end if;
  f:=replace(f,old_text,new_text);

  old_text := $old$'fire',bonus/sent,'armor',tech/sent,'roster',types,'x',ax,'y',ay));$old$;
  new_text := $new$'fire',bonus/sent,'armor',tech/sent,'roster',types,'commanders',commander_ids,'x',ax,'y',ay));$new$;
  if position(old_text in f)=0 then raise exception 'commander order roster anchor missing'; end if;
  f:=replace(f,old_text,new_text);

  old_text := $old$     if idx>0 then
       defender:=coalesce(r.zones->place->>0,defender);
       held:=coalesce((r.zones->place->>1)::int,3);
       defender_hp:=coalesce((r.zones->place->>2)::numeric,held*100);
     end if;
     r.orders:=r.orders-oid;$old$;
  new_text := $new$     if idx>0 then
       defender:=coalesce(r.zones->place->>0,defender);
       held:=coalesce((r.zones->place->>1)::int,3);
       defender_hp:=coalesce((r.zones->place->>2)::numeric,held*100);
     end if;
     defender_before:=defender;
     r.orders:=r.orders-oid;$new$;
  if position(old_text in f)=0 then raise exception 'battle defender snapshot anchor missing'; end if;
  f:=replace(f,old_text,new_text);

  old_text := $old$       if not (obj->>'fighting')::boolean then
         arm:=case when kind='armor' then sent else coalesce((obj->>'tanks')::int,0) end;
         for uid,u in select key,value from jsonb_each(r.field) where value->>'area'=dst and value->>'owner'=defender and (value->>'due')::numeric<=event_time loop
           if (r.campaign is not null and coalesce((u->>'site')::int,0)=idx) or ((u->>'x')::numeric-(sites->dst->idx->>1)::numeric)^2+((u->>'y')::numeric-(sites->dst->idx->>2)::numeric)^2<=25 then
             held:=held+1;defender_hp:=defender_hp+coalesce((u->>'hp')::numeric,100);r.field:=r.field-uid;
             if u->>'kind'='at' and arm>0 then hp:=greatest(0,hp-45);arm:=arm-1;end if;
           end if;
         end loop;
       end if;$old$;
  new_text := $new$       if not (obj->>'fighting')::boolean then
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
       end if;$new$;
  if position(old_text in f)=0 then raise exception 'defender commander capture anchor missing'; end if;
  f:=replace(f,old_text,new_text);

  old_text := $old$       end if;
       if r.campaign->'stance'->>p='rush' then$new$;
  new_text := $new$       end if;
       defense_damage:=greatest(5,defense_damage-defense_skill*5);
       if r.campaign->'stance'->>p='rush' then$new$;
  if position(old_text in f)=0 then raise exception 'defender skill damage anchor missing'; end if;
  f:=replace(f,old_text,new_text);

  old_text := $old$       defender_hp:=greatest(0,defender_hp-damage);
       hp:=greatest(0,hp-defense_damage);
       sent:=ceil(hp/100)::int;held:=ceil(defender_hp/100)::int;$old$;
  new_text := $new$       defender_hp:=greatest(0,defender_hp-damage);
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
       end if;$new$;
  if position(old_text in f)=0 then raise exception 'casualty and commander XP anchor missing'; end if;
  f:=replace(f,old_text,new_text);

  old_text := $old$       elsif sent>0 then
         r.orders:=r.orders||jsonb_build_object(oid,obj||jsonb_build_object('units',sent,'hp',hp,'due',event_time+3,'fighting',true));$old$;
  new_text := $new$       elsif sent>0 then
         if obj ? 'roster' then
           select coalesce(jsonb_agg(value order by ordinality),'[]'::jsonb) into roster_survivors
           from jsonb_array_elements(obj->'roster') with ordinality as survivors(value,ordinality)
           where ordinality<=sent;
           obj:=obj||jsonb_build_object('roster',roster_survivors);
         end if;
         r.orders:=r.orders||jsonb_build_object(oid,obj||jsonb_build_object('units',sent,'hp',hp,'due',event_time+3,'fighting',true));$new$;
  if position(old_text in f)=0 then raise exception 'survivor roster anchor missing'; end if;
  f:=replace(f,old_text,new_text);

  old_text := $old$     if not(r.orders ? oid) then
       r.report:=jsonb_build_array(jsonb_build_array(p,dst,defender,(obj->>'initial')::int,idx,kind))||r.report;
       if jsonb_array_length(r.report)>10 then r.report:=r.report-10;end if;
     end if;$old$;
  new_text := $new$     if attacker_losses>0 or defender_losses>0 or not(r.orders ? oid) then
       r.report:=jsonb_build_array(jsonb_build_array(p,dst,defender_before,(obj->>'initial')::int,idx,kind,null,attacker_losses,defender_losses))||r.report;
       if jsonb_array_length(r.report)>10 then r.report:=r.report-10;end if;
     end if;$new$;
  if position(old_text in f)=0 then raise exception 'battle report casualties anchor missing'; end if;
  f:=replace(f,old_text,new_text);

  old_text := $old$idx:=(obj->>'city')::int;kind:=obj->>'kind';place:=dst||':'||idx;$old$;
  new_text := $new$idx:=(obj->>'city')::int;kind:=obj->>'kind';place:=dst||':'||idx;
     attacker_losses:=0;defender_losses:=0;defense_skill:=0;defender_commanders:='[]'::jsonb;$new$;
  if position(old_text in f)=0 then raise exception 'battle state reset anchor missing'; end if;
  f:=replace(f,old_text,new_text);

  old_text := $old$return jsonb_build_object('campaign',r.campaign,'wings',r.wings,'field',r.field,'fleet',r.fleet,'money',r.money->me,'serverTime',extract(epoch from stamp),'teams',r.teams,'bots',r.bots,'goal',r.goal,$old$;
  new_text := $new$return jsonb_build_object('campaign',r.campaign,'fronts',world_match.fronts42(r,me),'wings',r.wings,'field',r.field,'fleet',r.fleet,'money',r.money->me,'serverTime',extract(epoch from stamp),'teams',r.teams,'bots',r.bots,'goal',r.goal,$new$;
  if position(old_text in f)=0 then raise exception 'frontlines return payload anchor missing'; end if;
  f:=replace(f,old_text,new_text);

  execute f;
end
$field$;
