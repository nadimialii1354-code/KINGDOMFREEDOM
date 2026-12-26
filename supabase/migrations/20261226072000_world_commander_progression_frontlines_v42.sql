create or replace function world_match.fronts42(r world_match.field_rooms, me text)
returns jsonb
language sql
stable
set search_path=''
as $fronts$
with board_countries as (
  select key, value from jsonb_each(coalesce(r.board,'{}'::jsonb))
),
adjacency as (
  select split_part(f.id,':',1) as a,
         split_part(e.key,':',1) as b,
         count(*)::int as segments
  from board_countries ba
  join world_match.front40 f on split_part(f.id,':',1)=ba.key
  cross join lateral jsonb_each(f.edges) as e(key,value)
  join board_countries bb on bb.key=split_part(e.key,':',1)
  where ba.key<bb.key
  group by split_part(f.id,':',1),split_part(e.key,':',1)
),
raw as (
  select
    case when ba.value->>0=me or world_match.allied_v6(r.teams,ba.value->>0,me) then a.a else a.b end as own_country,
    case when ba.value->>0=me or world_match.allied_v6(r.teams,ba.value->>0,me) then a.b else a.a end as enemy_country,
    case when ba.value->>0=me or world_match.allied_v6(r.teams,ba.value->>0,me) then ba.value->>0 else bb.value->>0 end as own_owner,
    case when ba.value->>0=me or world_match.allied_v6(r.teams,ba.value->>0,me) then bb.value->>0 else ba.value->>0 end as enemy_owner,
    a.segments,
    case when ba.value->>0=me or world_match.allied_v6(r.teams,ba.value->>0,me)
      then coalesce((ba.value->>1)::int,0) else coalesce((bb.value->>1)::int,0) end as own_garrison,
    case when ba.value->>0=me or world_match.allied_v6(r.teams,ba.value->>0,me)
      then coalesce((bb.value->>1)::int,0) else coalesce((ba.value->>1)::int,0) end as enemy_garrison,
    coalesce((r.campaign->'wars'->>world_match.pair40(ba.value->>0,bb.value->>0))::numeric,0) as war_start
  from adjacency a
  join board_countries ba on ba.key=a.a
  join board_countries bb on bb.key=a.b
  where ba.value->>0 is distinct from bb.value->>0
    and not world_match.allied_v6(r.teams,ba.value->>0,bb.value->>0)
    and (ba.value->>0=me or bb.value->>0=me
      or world_match.allied_v6(r.teams,ba.value->>0,me)
      or world_match.allied_v6(r.teams,bb.value->>0,me))
    and coalesce((r.campaign->'wars'->>world_match.pair40(ba.value->>0,bb.value->>0))::numeric,0)>0
),
summary as (
  select d.*,
    d.own_garrison
      + (select count(*)::int from jsonb_each(coalesce(r.field,'{}'::jsonb)) fu
         where fu.value->>'area'=d.own_country
           and world_match.allied_v6(r.teams,fu.value->>'owner',me))
      + (select coalesce(sum((ord.value->>'units')::int),0)::int
         from jsonb_each(coalesce(r.orders,'{}'::jsonb)) ord
         where ord.value->>'dst'=d.enemy_country
           and world_match.allied_v6(r.teams,ord.value->>'owner',me)
           and ord.value->>'kind' in ('order','armor','landing')) as friendly_troops,
    d.enemy_garrison
      + (select count(*)::int from jsonb_each(coalesce(r.field,'{}'::jsonb)) fu
         where fu.value->>'area'=d.enemy_country
           and world_match.allied_v6(r.teams,fu.value->>'owner',d.enemy_owner))
      + (select coalesce(sum((ord.value->>'units')::int),0)::int
         from jsonb_each(coalesce(r.orders,'{}'::jsonb)) ord
         where ord.value->>'dst'=d.own_country
           and world_match.allied_v6(r.teams,ord.value->>'owner',d.enemy_owner)
           and ord.value->>'kind' in ('order','armor','landing')) as enemy_troops,
    (select count(*)::int from jsonb_each(coalesce(r.zones,'{}'::jsonb)) z
      where split_part(z.key,':',1)=d.enemy_country
        and world_match.allied_v6(r.teams,z.value->>0,me)) as captured_sites,
    (select count(*)::int from world_match.front40 f
      where split_part(f.id,':',1)=d.enemy_country) as total_sites
  from raw d
)
select coalesce(jsonb_agg(jsonb_build_object(
  'id',own_country||'|'||enemy_country,
  'own',own_country,
  'enemy',enemy_country,
  'ownOwner',own_owner,
  'enemyOwner',enemy_owner,
  'segments',segments,
  'friendlyTroops',friendly_troops,
  'enemyTroops',enemy_troops,
  'progress',least(100,greatest(0,round(100.0*captured_sites/greatest(1,total_sites))::int)),
  'active',war_start<=r.elapsed,
  'remaining',greatest(0,ceil(war_start-r.elapsed)::int),
  'status',case
    when friendly_troops>=greatest(1,ceil(enemy_troops*1.2)::int) then 'برتری شما'
    when enemy_troops>=greatest(1,ceil(friendly_troops*1.2)::int) then 'فشار دشمن'
    else 'نبرد متوازن'
  end
) order by own_country,enemy_country),'[]'::jsonb)
from summary
$fronts$;

create or replace function world_match.award_commander_xp42(
  campaign jsonb,
  nation text,
  commander_ids jsonb,
  xp_gain integer,
  won boolean,
  units_lost integer
)
returns jsonb
language plpgsql
immutable
set search_path=''
as $award$
declare
  commander_id text;
  commander_data jsonb;
  commander_skills jsonb;
  old_level int;
  new_level int;
  new_xp int;
begin
  if campaign is null or nation is null or commander_ids is null
     or jsonb_typeof(commander_ids)<>'array' then
    return campaign;
  end if;
  for commander_id in
    select distinct value from jsonb_array_elements_text(commander_ids)
  loop
    commander_data:=campaign->'armies'->nation->commander_id;
    if commander_data is null then continue; end if;
    old_level:=coalesce((commander_data->>'level')::int,1);
    new_xp:=coalesce((commander_data->>'xp')::int,0)+greatest(0,coalesce(xp_gain,0));
    new_level:=least(10,greatest(1,1+floor(new_xp/100.0)::int));
    commander_skills:=coalesce(commander_data->'skills',jsonb_build_object(
      'attack',case when coalesce((commander_data->>'trait')::int,2)=0 then 1 else 0 end,
      'defense',case when coalesce((commander_data->>'trait')::int,2)=1 then 1 else 0 end,
      'armor',0,
      'logistics',case when coalesce((commander_data->>'trait')::int,2)=2 then 1 else 0 end
    ));
    commander_data:=commander_data||jsonb_build_object(
      'xp',new_xp,
      'level',new_level,
      'skillPoints',coalesce((commander_data->>'skillPoints')::int,0)+greatest(0,new_level-old_level),
      'skills',commander_skills,
      'battles',coalesce((commander_data->>'battles')::int,0)+1,
      'wins',coalesce((commander_data->>'wins')::int,0)+case when coalesce(won,false) then 1 else 0 end,
      'losses',coalesce((commander_data->>'losses')::int,0)+greatest(0,coalesce(units_lost,0))
    );
    campaign:=jsonb_set(campaign,array['armies',nation,commander_id],commander_data,true);
  end loop;
  return campaign;
end
$award$;
