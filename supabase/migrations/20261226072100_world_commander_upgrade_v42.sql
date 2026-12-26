do $manage$
declare
  f text;
  old_text text;
  new_text text;
begin
  select pg_get_functiondef(p.oid) into f
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='world_match' and p.proname='manage40';

  old_text := $old$elsif act='marshal' then
   if length(trim(dst)) not between 1 and 25 or n not between 0 and 2 then raise exception 'invalid';end if;
   select count(*) into unit_count from jsonb_object_keys(coalesce(c->'armies'->p,'{}'::jsonb));
   if unit_count>=8 then raise exception 'generals';end if;
   if coalesce((res->>'manpower')::int,0)<2 then raise exception 'stock';end if;
   res:=jsonb_set(res,'{manpower}',to_jsonb((res->>'manpower')::int-2),true);
   t:=gen_random_uuid()::text;
   c:=jsonb_set(c,'{armies}',coalesce(c->'armies','{}'::jsonb),true);
   c:=jsonb_set(c,array['armies',p],coalesce(c->'armies'->p,'{}'::jsonb)||jsonb_build_object(t,jsonb_build_object('id',t,'name',trim(dst),'trait',n,'order','reserve','target','')),true);
   price:=12;
 elsif act='template' then$old$;
  new_text := $new$elsif act='marshal' then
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
 elsif act='template' then$old$;
  if position(old_text in f)=0 then raise exception 'manage40 marshal anchor missing'; end if;
  f:=replace(f,old_text,new_text);
  execute f;
$manage$;
