import { NextResponse } from "next/server";

export const revalidate = 86400;

export async function GET() {
  const endpoints = [
    "https://restcountries.com/v3.1/all?fields=name,capital,population,area,region,subregion,cca2,flags",
    "https://restcountries.com/v3.1/all?fields=name,capital,population,area,region,subregion,cca2"
  ];
  for (const endpoint of endpoints) {
    try {
      const response = await fetch(endpoint, { next: { revalidate: 86400 }, headers: { Accept: "application/json" } });
      if (!response.ok) continue;
      const rows = await response.json();
      if (!Array.isArray(rows) || rows.length < 150) continue;
      const countries = rows.filter((row: any) => row?.name?.common).map((row: any) => ({
        name: row.name.common,
        capital: row.capital?.[0] ?? "—",
        population: Number(row.population) || 0,
        area: Number(row.area) || 0,
        region: row.region ?? "—",
        subregion: row.subregion ?? "—",
        cca2: String(row.cca2 ?? "").toUpperCase(),
        flag: row.flags?.svg ?? row.flags?.png ?? ""
      }));
      return NextResponse.json({ countries }, { headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" } });
    } catch { /* try alternate source query */ }
  }
  return NextResponse.json({ error: "Country data source is temporarily unavailable" }, { status: 503 });
}
