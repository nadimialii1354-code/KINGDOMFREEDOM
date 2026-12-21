create schema if not exists world_match;
create table world_match.live_rooms(
 code text primary key, updated timestamptz not null default now(),
 opened timestamptz not null default now(), turn int not null default 0,
 players text[] not null default '{}', keys jsonb not null default '{}',
 board jsonb not null default '{}', orders jsonb not null default '{}',
 report jsonb not null default '[]', winner text, elapsed numeric not null default 0, rate int not null default 1,
 host text, seen jsonb not null default '{}', neutral jsonb not null default '{}' 
);
alter table world_match.live_rooms enable row level security;
revoke all on world_match.live_rooms from public, anon, authenticated;
create index world_live_updated on world_match.live_rooms(updated);
create or replace function public.world_live_v2(
 action text, pin text, ticket text, nation text default '', origin text default '',
 destination text default '', amount int default 0, expected int default -1
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 r world_match.live_rooms;
 me text; ident text; p text; src text; dst text; defender text; loss int; sent int;
 obj jsonb; total int; cell jsonb; stamp timestamptz; until_time numeric; event_time numeric; add_days int; oid text; travel int; held int;
 allowed constant text[]:=string_to_array($map$Zimbabwe|Zambia|Yemen|Vietnam|Venezuela|Vatican|Vanuatu|Uzbekistan|Uruguay|Micronesia|Marshall Is.|N. Mariana Is.|U.S. Virgin Is.|Guam|American Samoa|Puerto Rico|United States of America|S. Geo. and the Is.|Br. Indian Ocean Ter.|Saint Helena|Pitcairn Is.|Anguilla|Falkland Is.|Cayman Is.|Bermuda|British Virgin Is.|Turks and Caicos Is.|Montserrat|Jersey|Guernsey|Isle of Man|United Kingdom|United Arab Emirates|Ukraine|Uganda|Turkmenistan|Turkey|Tunisia|Trinidad and Tobago|Tonga|Togo|Timor-Leste|Thailand|Tanzania|Tajikistan|Taiwan|Syria|Switzerland|Sweden|eSwatini|Suriname|S. Sudan|Sudan|Sri Lanka|Spain|South Korea|South Africa|Somalia|Somaliland|Solomon Is.|Slovakia|Slovenia|Singapore|Sierra Leone|Seychelles|Serbia|Senegal|Saudi Arabia|São Tomé and Principe|San Marino|Samoa|St. Vin. and Gren.|Saint Lucia|St. Kitts and Nevis|Rwanda|Russia|Romania|Qatar|Portugal|Poland|Philippines|Peru|Paraguay|Papua New Guinea|Panama|Palau|Pakistan|Oman|Norway|North Korea|Nigeria|Niger|Nicaragua|New Zealand|Niue|Cook Is.|Netherlands|Aruba|Curaçao|Nepal|Nauru|Namibia|Mozambique|Morocco|W. Sahara|Montenegro|Mongolia|Moldova|Monaco|Mexico|Mauritius|Mauritania|Malta|Mali|Maldives|Malaysia|Malawi|Madagascar|Macedonia|Luxembourg|Lithuania|Liechtenstein|Libya|Liberia|Lesotho|Lebanon|Latvia|Laos|Kyrgyzstan|Kuwait|Kosovo|Kiribati|Kenya|Kazakhstan|Jordan|Japan|Jamaica|Italy|Israel|Palestine|Ireland|Iraq|Iran|Indonesia|India|Iceland|Hungary|Honduras|Haiti|Guyana|Guinea-Bissau|Guinea|Guatemala|Grenada|Greece|Ghana|Germany|Georgia|Gambia|Gabon|France|St. Pierre and Miquelon|Wallis and Futuna Is.|St-Martin|St-Barthélemy|Fr. Polynesia|New Caledonia|Fr. S. Antarctic Lands|Åland|Finland|Fiji|Ethiopia|Estonia|Eritrea|Eq. Guinea|El Salvador|Egypt|Ecuador|Dominican Rep.|Dominica|Djibouti|Greenland|Faeroe Is.|Denmark|Czechia|N. Cyprus|Cyprus|Cuba|Croatia|Côte d'Ivoire|Costa Rica|Dem. Rep. Congo|Congo|Comoros|Colombia|China|Macao|Hong Kong|Chile|Chad|Central African Rep.|Cabo Verde|Canada|Cameroon|Cambodia|Myanmar|Burundi|Burkina Faso|Bulgaria|Brunei|Brazil|Botswana|Bosnia and Herz.|Bolivia|Bhutan|Benin|Belize|Belgium|Belarus|Barbados|Bangladesh|Bahrain|Bahamas|Azerbaijan|Austria|Australia|Indian Ocean Ter.|Heard I. and McDonald Is.|Norfolk Island|Ashmore and Cartier Is.|Armenia|Argentina|Antigua and Barb.|Angola|Andorra|Algeria|Albania|Afghanistan|Siachen Glacier|Antarctica|Sint Maarten$map$,'|');
begin
 if ticket is null or ticket !~ '^[a-f0-9]{32}$' or pin is null or length(pin)>16 or action is null then raise exception 'invalid'; end if;
 ident:=encode(sha256(convert_to(ticket,'UTF8')),'hex');
 if action='create' then
   delete from world_match.live_rooms where updated<now()-interval '48 hours';
   pin:=upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
   insert into world_match.live_rooms(code) values(pin);
 end if;
 select * into r from world_match.live_rooms where code=pin and updated>now()-interval '48 hours' for update;
 if not found then raise exception 'missing'; end if;
 me:=r.keys->>ident;
 if action in ('create','join') and me is null then
   if r.turn<>0 or cardinality(r.players)>=6 then raise exception 'closed';end if;
   if nation is null or not(nation=any(allowed)) or r.board ? nation then raise exception 'occupied';end if;
   me:=nation;
   r.players:=array_append(r.players,me);
   r.keys:=r.keys||jsonb_build_object(ident,me);
   r.board:=r.board||jsonb_build_object(me,jsonb_build_array(me,22));
 elsif me is null then raise exception 'missing';
 elsif action='start' then
   if me<>coalesce(r.host,r.players[1]) or r.turn<>0 or cardinality(r.players)<2 then raise exception 'waiting';end if;
   r.turn:=1;r.opened:=clock_timestamp();
 elsif action not in ('poll','join','speed','order','recall') then raise exception 'invalid';end if;

 -- Advance the authoritative clock only once under the room row lock.
 stamp:=clock_timestamp();
 r.seen:=r.seen||jsonb_build_object(me,extract(epoch from stamp));
 if r.host is null or extract(epoch from stamp)-coalesce((r.seen->>r.host)::numeric,0)>35 then r.host:=me;end if;
 if r.turn>0 and r.winner is null then
   until_time:=r.elapsed+greatest(0,extract(epoch from stamp-r.opened))*r.rate;
   r.opened:=stamp;
   -- Jump directly between arrivals and battle pulses, even after reconnecting.
   loop
     select key,value into oid,obj from jsonb_each(r.orders)
       order by (value->>'due')::numeric,key limit 1;
     event_time:=coalesce((obj->>'due')::numeric,until_time);
     add_days:=floor(least(event_time,until_time)/24)::int-floor(r.elapsed/24)::int;
     if add_days>0 then
       for src,cell in select key,value from jsonb_each(r.board) loop
         r.board:=jsonb_set(r.board,array[src,'1'],to_jsonb(greatest((cell->>1)::int,least(120,(cell->>1)::int+2*add_days))));
       end loop;
     end if;
     r.elapsed:=least(event_time,until_time);
     exit when oid is null or event_time>until_time;
     p:=obj->>'owner';dst:=obj->>'dst';sent:=(obj->>'units')::int;
     defender:=r.board->dst->>0;
     held:=coalesce((r.board->dst->>1)::int,(r.neutral->>dst)::int,4);
     r.orders:=r.orders-oid;
     if defender=p then held:=held+sent;
     else
       loss:=least(sent,held,3);
       sent:=sent-loss;held:=held-loss;
       if held=0 and sent>0 then
         held:=sent;defender:=p;r.neutral:=r.neutral-dst;
       elsif sent>0 then
         r.orders:=r.orders||jsonb_build_object(oid,obj||jsonb_build_object('units',sent,'due',event_time+3,'fighting',true));
       else held:=greatest(1,held);end if;
     end if;
     if defender is null then r.neutral:=r.neutral||jsonb_build_object(dst,held);
     else r.board:=r.board||jsonb_build_object(dst,jsonb_build_array(defender,held));end if;
     if not(r.orders ? oid) then
       r.report:=jsonb_build_array(jsonb_build_array(p,dst,defender,(obj->>'initial')::int))||r.report;
       if jsonb_array_length(r.report)>10 then r.report:=r.report-10;end if;
     end if;
     select count(distinct side) into total from (
       select value->>0 side from jsonb_each(r.board) union all select value->>'owner' from jsonb_each(r.orders)
     ) sides;
     select value->>0 into r.winner from jsonb_each(r.board) group by value->>0 having count(*)>=12 or total=1 limit 1;
     if r.winner is not null then r.rate:=0;exit;end if;
   end loop;
   r.turn:=1+floor(r.elapsed/24)::int;
 end if;
 if action in ('speed','order','recall') and r.turn=0 then raise exception 'waiting';end if;
 if r.winner is null then
   if action='speed' then
     if r.host<>me or amount is null or amount not in (0,1,2,4) then raise exception 'invalid';end if;
     r.rate:=amount;
   elsif action='order' then
     if (r.board->origin->>0) is distinct from me or destination is null or not(destination=any(allowed))
      or origin=destination or amount is null or amount<1 or amount>=(r.board->origin->>1)::int then raise exception 'invalid';end if;
     if (select count(*) from jsonb_each(r.orders) where value->>'owner'=me)>=8 then raise exception 'limit';end if;
     r.board:=jsonb_set(r.board,array[origin,'1'],to_jsonb((r.board->origin->>1)::int-amount));
     travel:=case when r.board->destination->>0=me then 8 else 14 end;
     r.orders:=r.orders||jsonb_build_object(gen_random_uuid()::text,jsonb_build_object(
      'src',origin,'dst',destination,'owner',me,'units',amount,'initial',amount,'start',r.elapsed,'due',r.elapsed+travel,'fighting',false));
   elsif action='recall' then
     obj:=r.orders->destination;
     if (obj->>'owner') is distinct from me or (obj->>'fighting')::boolean or (r.board->(obj->>'src')->>0) is distinct from me then raise exception 'late';end if;
     src:=obj->>'src';
     r.board:=jsonb_set(r.board,array[src,'1'],to_jsonb((r.board->src->>1)::int+(obj->>'units')::int));
     r.orders:=r.orders-destination;
   end if;
 end if;
 update world_match.live_rooms set updated=stamp,opened=r.opened,turn=r.turn,players=r.players,keys=r.keys,
 board=r.board,orders=r.orders,report=r.report,winner=r.winner,rate=r.rate,elapsed=r.elapsed,host=r.host,seen=r.seen,neutral=r.neutral where code=r.code;
 return jsonb_build_object('pin',r.code,'me',me,'players',r.players,'turn',r.turn,'board',r.board,
 'report',r.report,'winner',r.winner,'elapsed',r.elapsed,'rate',r.rate,'host',r.host,'moves',r.orders,'neutral',r.neutral,
 'online',array(select key from jsonb_each_text(r.seen) where extract(epoch from stamp)-value::numeric<20));
end $$;
revoke all on function public.world_live_v2(text,text,text,text,text,text,int,int) from public;
grant execute on function public.world_live_v2(text,text,text,text,text,text,int,int) to anon,authenticated;

