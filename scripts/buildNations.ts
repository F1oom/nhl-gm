/**
 * Each player's national team, for the Olympics, the 4 Nations and the
 * All-Star tournament. Starts from his birth country (NHL API), then takes EA's
 * listed nationality where it has one (the top players), then a short list of
 * known cases where a player represents a country other than his birthplace.
 * Writes src/data/generated/nations.json: { [playerId]: "CAN" | "USA" | ... }.
 *
 * Run:  node --import tsx scripts/buildNations.ts
 */
import { withPast } from "./lib/pastPlayers.ts";
import { readFileSync, writeFileSync } from "node:fs";

const DIR = "src/data/generated";
const read = (f: string) => JSON.parse(readFileSync(`${DIR}/${f}`, "utf8"));
// the NHL API uses ISO codes; international hockey uses IOC ones
const IOC: Record<string, string> = { DEU: "GER", CHE: "SUI", LVA: "LAT", DNK: "DEN", SVN: "SLO", NLD: "NED", GBR: "GBR", HRV: "CRO" };
const EA_NATION: Record<string, string> = {
  Canada: "CAN", "United States": "USA", USA: "USA", Sweden: "SWE", Finland: "FIN", Russia: "RUS", Czechia: "CZE", "Czech Republic": "CZE",
  Switzerland: "SUI", Germany: "GER", Slovakia: "SVK", Latvia: "LAT", Denmark: "DEN", Norway: "NOR", Austria: "AUT", France: "FRA",
  Belarus: "BLR", Slovenia: "SLO", Australia: "AUS", Kazakhstan: "KAZ", Ukraine: "UKR", Italy: "ITA", Netherlands: "NED", "Great Britain": "GBR",
};
// born in one country, plays for another (where EA doesn't already say so)
const OVERRIDE: Record<string, string> = {
  "Jakob Chychrun": "CAN",
  // no birthplace in the rosters we pull; from the NHL's player pages
  "Matt Tomkins": "CAN", "Dominic James": "USA", "Jonas Johansson": "SWE", "John Leonard": "USA", "Adam Jiricek": "CZE",
  "Theo Lindstein": "SWE", "Filip Bystedt": "SWE", "Martin Chromiak": "SVK", "Arvid Soderblom": "SWE",
};

const league = read("league.json") as { players: { id: number; name: string }[] };
const raw = [...(read("league.raw.json").players as any[]), ...(read("extra.raw.json").players as any[])];
const birth = new Map<number, string>(raw.map((p) => [p.id, p.birthCountry]));
const ea = read("ea.raw.json").players as { firstName: string; lastName: string; nationality: string | null }[];
const eaBy = new Map(ea.map((p) => [`${p.firstName} ${p.lastName}`, p.nationality]));

const out: Record<number, string> = {};
const counts: Record<string, number> = {};
const changed: string[] = [];
for (const p of withPast(league.players)) {
  let code = birth.get(p.id);
  if (code) code = IOC[code] ?? code;
  const e = eaBy.get(p.name);
  if (e && EA_NATION[e] && EA_NATION[e] !== code) { changed.push(`${p.name}: born ${code ?? "?"}, EA ${EA_NATION[e]}`); code = EA_NATION[e]; }
  if (OVERRIDE[p.name]) code = OVERRIDE[p.name];
  if (!code) continue;
  out[p.id] = code;
  counts[code] = (counts[code] ?? 0) + 1;
}
// players only in an earlier league keep the country they had
writeFileSync(`${DIR}/nations.json`, JSON.stringify({ ...read("nations.json"), ...out }));
console.log(`${Object.keys(out).length} of ${league.players.length} players`, counts);
if (changed.length) console.log("EA nationality differs from birthplace:\n  " + changed.join("\n  "));
