create schema if not exists world_match;
create table world_match.rooms(
 code text primary key, updated timestamptz not null default now(),
 opened timestamptz not null default now(), turn int not null default 0,
 players text[] not null default '{}', keys jsonb not null default '{}',
 board jsonb not null default '{}', orders jsonb not null default '{}',
 report jsonb not null default '[]', winner text
);
alter table world_match.rooms enable row level security;
revoke all on world_match.rooms from public, anon, authenticated;
create index world_match_updated on world_match.rooms(updated);
create or replace function public.world_orders_v1(
 action text, pin text, ticket text, nation text default '', origin text default '',
 destination text default '', amount int default 0, expected int default -1
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 r world_match.rooms;
 me text; ident text; p text; src text; dst text; defender text; loss int; sent int;
 obj jsonb; live text[]; total int; ready text[]; held int;
 allowed constant text[]:=string_to_array($map$Zimbabwe|Zambia|Yemen|Vietnam|Venezuela|Vatican|Vanuatu|Uzbekistan|Uruguay|Micronesia|Marshall Is.|N. Mariana Is.|U.S. Virgin Is.|Guam|American Samoa|Puerto Rico|United States of America|S. Geo. and the Is.|Br. Indian Ocean Ter.|Saint Helena|Pitcairn Is.|Anguilla|Falkland Is.|Cayman Is.|Bermuda|British Virgin Is.|Turks and Caicos Is.|Montserrat|Jersey|Guernsey|Isle of Man|United Kingdom|United Arab Emirates|Ukraine|Uganda|Turkmenistan|Turkey|Tunisia|Trinidad and Tobago|Tonga|Togo|Timor-Leste|Thailand|Tanzania|Tajikistan|Taiwan|Syria|Switzerland|Sweden|eSwatini|Suriname|S. Sudan|Sudan|Sri Lanka|Spain|South Korea|South Africa|Somalia|Somaliland|Solomon Is.|Slovakia|Slovenia|Singapore|Sierra Leone|Seychelles|Serbia|Senegal|Saudi Arabia|São Tomé and Principe|San Marino|Samoa|St. Vin. and Gren.|Saint Lucia|St. Kitts and Nevis|Rwanda|Russia|Romania|Qatar|Portugal|Poland|Philippines|Peru|Paraguay|Papua New Guinea|Panama|Palau|Pakistan|Oman|Norway|North Korea|Nigeria|Niger|Nicaragua|New Zealand|Niue|Cook Is.|Netherlands|Aruba|Curaçao|Nepal|Nauru|Namibia|Mozambique|Morocco|W. Sahara|Montenegro|Mongolia|Moldova|Monaco|Mexico|Mauritius|Mauritania|Malta|Mali|Maldives|Malaysia|Malawi|Madagascar|Macedonia|Luxembourg|Lithuania|Liechtenstein|Libya|Liberia|Lesotho|Lebanon|Latvia|Laos|Kyrgyzstan|Kuwait|Kosovo|Kiribati|Kenya|Kazakhstan|Jordan|Japan|Jamaica|Italy|Israel|Palestine|Ireland|Iraq|Iran|Indonesia|India|Iceland|Hungary|Honduras|Haiti|Guyana|Guinea-Bissau|Guinea|Guatemala|Grenada|Greece|Ghana|Germany|Georgia|Gambia|Gabon|France|St. Pierre and Miquelon|Wallis and Futuna Is.|St-Martin|St-Barthélemy|Fr. Polynesia|New Caledonia|Fr. S. Antarctic Lands|Åland|Finland|Fiji|Ethiopia|Estonia|Eritrea|Eq. Guinea|El Salvador|Egypt|Ecuador|Dominican Rep.|Dominica|Djibouti|Greenland|Faeroe Is.|Denmark|Czechia|N. Cyprus|Cyprus|Cuba|Croatia|Côte d'Ivoire|Costa Rica|Dem. Rep. Congo|Congo|Comoros|Colombia|China|Macao|Hong Kong|Chile|Chad|Central African Rep.|Cabo Verde|Canada|Cameroon|Cambodia|Myanmar|Burundi|Burkina Faso|Bulgaria|Brunei|Brazil|Botswana|Bosnia and Herz.|Bolivia|Bhutan|Benin|Belize|Belgium|Belarus|Barbados|Bangladesh|Bahrain|Bahamas|Azerbaijan|Austria|Australia|Indian Ocean Ter.|Heard I. and McDonald Is.|Norfolk Island|Ashmore and Cartier Is.|Armenia|Argentina|Antigua and Barb.|Angola|Andorra|Algeria|Albania|Afghanistan|Siachen Glacier|Antarctica|Sint Maarten$map$,'|');
begin
 if ticket is null or ticket !~ '^[a-f0-9]{32}$' or pin is null or length(pin)>16 or action is null then raise exception 'invalid'; end if;
 ident:=encode(sha256(convert_to(ticket,'UTF8')),'hex');
 if action='create' then
   delete from world_match.rooms where updated<now()-interval '48 hours';
   pin:=upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
   insert into world_match.rooms(code) values(pin);
 end if;
 select * into r from world_match.rooms where code=pin and updated>now()-interval '48 hours' for update;
 if not found then raise exception 'missing'; end if;
 me:=r.keys->>ident;
 if action in ('create','join') and me is null then
   if r.turn<>0 or cardinality(r.players)>=6 then raise exception 'closed';end if;
   if nation is null or not(nation=any(allowed)) or r.board ? nation then raise exception 'occupied';end if;
   me:=nation;
   r.players:=array_append(r.players,me);
   r.keys:=r.keys||jsonb_build_object(ident,me);
   r.board:=r.board||jsonb_build_object(me,jsonb_build_array(me,14));
 elsif me is null then raise exception 'missing';
 elsif action='start' then
   if me<>r.players[1] or r.turn<>0 or cardinality(r.players)<2 then raise exception 'waiting';end if;
   r.turn:=1;r.opened:=now();
 elsif action in ('order','pass','advance') then
   if expected is distinct from r.turn or r.turn=0 or r.winner is not null then raise exception 'stale';end if;
   select array_agg(distinct value->>0) into live from jsonb_each(r.board);
   if action='advance' then
     if now()<r.opened+interval '90 seconds' or not(me=any(live)) then raise exception 'waiting';end if;
   else
     if not(me=any(live)) or r.orders ? me then raise exception 'stale';end if;
     if action='order' then
       if (r.board->origin->>0) is distinct from me or destination is null or not(destination=any(allowed))
       or origin=destination or amount is null or amount<1 or amount>=(r.board->origin->>1)::int then raise exception 'invalid';end if;
       r.orders:=r.orders||jsonb_build_object(me,jsonb_build_array(origin,destination,amount));
     else r.orders:=r.orders||jsonb_build_object(me,'[]'::jsonb);end if;
   end if;
   if action='advance' or r.orders ?& live then
     r.report:='[]';
     -- Units depart together. Rotate arrival priority each turn.
     for p,obj in select key,value from jsonb_each(r.orders) loop
       if jsonb_array_length(obj)=0 then continue;end if;
       src:=obj->>0;
       r.board:=jsonb_set(r.board,array[src,'1'],to_jsonb((r.board->src->>1)::int-(obj->>2)::int));
     end loop;
     for i in 0..cardinality(r.players)-1 loop
       p:=r.players[1+((i+r.turn-1)%cardinality(r.players))];
       obj:=r.orders->p;
       if obj is null or jsonb_array_length(obj)=0 then continue;end if;
       dst:=obj->>1;sent:=(obj->>2)::int;defender:=r.board->dst->>0;
       held:=coalesce((r.board->dst->>1)::int,4);
       if defender=p then held:=held+sent;
       elsif sent>held then defender:=p;held:=sent-held;
       else held:=greatest(1,held-sent);end if;
       if defender is not null then r.board:=r.board||jsonb_build_object(dst,jsonb_build_array(defender,held));end if;
       r.report:=r.report||jsonb_build_array(jsonb_build_array(p,dst,defender,sent));
     end loop;
     for src,obj in select key,value from jsonb_each(r.board) loop
       r.board:=jsonb_set(r.board,array[src,'1'],to_jsonb(least(80,(obj->>1)::int+3)));
     end loop;
     select count(distinct value->>0) into total from jsonb_each(r.board);
     select value->>0 into r.winner from jsonb_each(r.board) group by value->>0 having count(*)>=7 or total=1 limit 1;
     r.orders:='{}';r.turn:=r.turn+1;r.opened:=now();
   end if;
 elsif action not in ('poll','join') then raise exception 'invalid';end if;
 if action<>'poll' then
   update world_match.rooms set updated=now(),opened=r.opened,turn=r.turn,players=r.players,keys=r.keys,
    board=r.board,orders=r.orders,report=r.report,winner=r.winner where code=r.code;
 end if;
 select array(select jsonb_object_keys(r.orders)) into ready;
 return jsonb_build_object('pin',r.code,'me',me,'players',r.players,'turn',r.turn,'ready',ready,'board',r.board,
 'report',r.report,'winner',r.winner,'wait',greatest(0,ceil(90-extract(epoch from now()-r.opened))));
end $$;
revoke all on function public.world_orders_v1(text,text,text,text,text,text,int,int) from public;
grant execute on function public.world_orders_v1(text,text,text,text,text,text,int,int) to anon,authenticated;

