import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

type CountryRow = { name:string; capital:string; population:number; area:number; region:string; subregion:string; cca2:string; flag:string };

async function fromRestCountries(): Promise<CountryRow[]> {
  const urls = [
    "https://restcountries.com/v3.1/all?fields=name,capital,population,area,region,subregion,cca2,flags",
    "https://restcountries.com/v2/all"
  ];
  for (const url of urls) {
    try {
      const response = await fetch(url, { cache:"no-store", headers:{Accept:"application/json"} });
      if (!response.ok) continue;
      const rows = await response.json();
      if (!Array.isArray(rows) || rows.length < 150) continue;
      const countries = rows.filter((r:any)=>r?.name?.common || typeof r?.name==="string").map((r:any)=> {
        const name = r.name?.common ?? r.name;
        const cca2 = String(r.cca2 ?? r.alpha2Code ?? "").toUpperCase();
        return {name,capital:Array.isArray(r.capital)?(r.capital[0]??"—"):(r.capital??"—"),population:Number(r.population)||0,area:Number(r.area)||0,region:r.region??"—",subregion:r.subregion??"—",cca2,flag:r.flags?.svg??r.flags?.png??r.flag??(cca2?"https://flagcdn.com/w320/"+cca2.toLowerCase()+".png":"")};
      });
      if (countries.length > 150) return countries;
    } catch {}
  }
  return [];
}

async function fromWorldBank(): Promise<CountryRow[]> {
  const [countriesResponse,populationResponse,areaResponse] = await Promise.all([
    fetch("https://api.worldbank.org/v2/country?format=json&per_page=400",{cache:"no-store"}),
    fetch("https://api.worldbank.org/v2/country/all/indicator/SP.POP.TOTL?format=json&mrnev=1&per_page=400",{cache:"no-store"}),
    fetch("https://api.worldbank.org/v2/country/all/indicator/AG.LND.TOTL.K2?format=json&mrnev=1&per_page=400",{cache:"no-store"})
  ]);
  if (!countriesResponse.ok || !populationResponse.ok || !areaResponse.ok) return [];
  const [countryPayload,populationPayload,areaPayload] = await Promise.all([
    countriesResponse.json(),populationResponse.json(),areaResponse.json()
  ]);
  const countryRows = Array.isArray(countryPayload?.[1]) ? countryPayload[1] : [];
  const populationRows = Array.isArray(populationPayload?.[1]) ? populationPayload[1] : [];
  const areaRows = Array.isArray(areaPayload?.[1]) ? areaPayload[1] : [];
  const populationByCode = new Map<string,number>();
  const areaByCode = new Map<string,number>();
  for (const row of populationRows) if (row?.countryiso3code && row?.value != null) populationByCode.set(row.countryiso3code,Number(row.value)||0);
  for (const row of areaRows) if (row?.countryiso3code && row?.value != null) areaByCode.set(row.countryiso3code,Number(row.value)||0);
  return countryRows.filter((r:any)=>r?.region?.value && r.region.value!=="Aggregates" && r.iso2Code).map((r:any)=>({
    name:r.name,capital:r.capitalCity||"—",population:populationByCode.get(r.id)||0,area:areaByCode.get(r.id)||0,
    region:r.region?.value||"—",subregion:r.region?.value||"—",cca2:String(r.iso2Code).toUpperCase(),
    flag:"https://flagcdn.com/w320/"+String(r.iso2Code).toLowerCase()+".png"
  }));
}

export async function GET() {
  try {
    let countries = await fromRestCountries();
    let source = "restcountries";
    if (countries.length < 150) {
      countries = await fromWorldBank();
      source = "worldbank";
    }
    if (countries.length < 150) throw new Error("Country data providers unavailable");
    return NextResponse.json({countries,source},{headers:{"Cache-Control":"public, s-maxage=3600, stale-while-revalidate=86400"}});
  } catch (error) {
    console.error("Country data API failed",error);
    return NextResponse.json({error:"Country data temporarily unavailable"},{status:503});
  }
}
