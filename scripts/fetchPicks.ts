/**
 * Who really holds each club's coming draft picks, from the same CapWages club pages as the
 * contracts (scripts/fetchContracts.ts), into src/data/generated/picks.json: only the picks that
 * have changed hands ("DET-2027-R2": "ANA").
 *
 * The picks have to match the rosters, so trades after the contracts were pulled are undone.
 * A first with a protection ("top-10 protected") has it in `protected`: the game settles those on lottery
 * night. Any other condition is left out, and the club that's owed the pick simply has it.
 *
 * Run:  node --import tsx scripts/fetchPicks.ts            (one request a club)
 *       node --import tsx scripts/fetchPicks.ts --saved    (from the pages' picks saved last time)
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const DIR = resolve(HERE, "../src/data/generated"), SAVED = resolve(HERE, "../.cache/picks.raw.json");
const json = (file: string) => JSON.parse(readFileSync(file, "utf8"));
/** The rosters' date: the day the contracts were pulled. */
const AS_OF = String(json(resolve(DIR, "contracts.raw.json")).fetchedAt).slice(0, 10);
/** Holders the pages can't tell us: `why` says how we know. */
const CORRECTIONS: Record<string, { holder: string; why: string }> = {
  "COL-2028-R3": { holder: "COL", why: "owed to the Islanders only if Colorado won the 2025 Stanley Cup; Florida did" },
};

/** Firsts whose "top 10" isn't a protection. */
const NOT_PROTECTED: Record<string, string> = {
  "TOR-2027-R1": "in the top 10 Toronto picks which of Philadelphia and Boston gets it, and never keeps it",
  "TOR-2028-R1": "the other half of the same deal",
};

interface PagePick { year: string; round: number; team: string; isTradedAway?: boolean; tradedDate: string | null; conditions?: string | string[] }
const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");
const teams = json(resolve(DIR, "league.raw.json")).teams as { tricode: string; fullName: string }[];
const triOf = new Map(teams.map((t) => [plain(t.fullName), t.tricode]));

let clubs: Record<string, PagePick[]> = {};
if (process.argv.includes("--saved") && existsSync(SAVED)) clubs = json(SAVED).clubs;
else {
  const slug = (name: string) => plain(name).toLowerCase().replace(/\./g, "").replace(/[^a-z]+/g, "_").replace(/^_|_$/g, "");
  for (const t of teams) {
    const res = await fetch(`https://capwages.com/teams/${slug(t.fullName)}`, { headers: { "user-agent": "Mozilla/5.0" } });
    const m = res.ok ? (await res.text()).match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/) : null;
    if (!m) throw new Error(`no data for ${t.tricode} (${res.status})`);
    const pp = JSON.parse(m[1]).props.pageProps;
    if (pp.teamMetadata?.tricode !== t.tricode) throw new Error(`the page for ${t.tricode} is ${pp.teamMetadata?.tricode}'s`);
    clubs[t.tricode] = pp.draftPicks;
    await new Promise((r) => setTimeout(r, 900));
  }
  writeFileSync(SAVED, JSON.stringify({ fetchedAt: new Date().toISOString(), clubs }, null, 1));
}

/** The page writes dates several ways: "Nov. 22 2026", "Mar. 7, 2024", "2024-08-20". */
const day = (s: string | null) => (!s ? "" : /^\d{4}-/.test(s) ? s.slice(0, 10) : new Date(`${s.replace(".", "")} UTC`).toISOString().slice(0, 10));
const topOf = new Map<string, number>(); // "Top-10 protected", "Outside the top 12, the Blackhawks get it"
const holders = new Map<string, string[]>(), lastMove = new Map<string, string>(), firstMove = new Map<string, string>();
for (const [holder, picks] of Object.entries(clubs)) for (const p of picks) {
  const tri = triOf.get(plain(p.team));
  if (!tri) throw new Error(`whose pick is this: ${p.team}?`);
  const id = `${tri}-${p.year}-R${p.round}`, when = day(p.tradedDate);
  const top = Number([p.conditions ?? []].flat().join(" ").match(/top[- ](\d+)/i)?.[1] ?? 0);
  if (top && p.round === 1 && !NOT_PROTECTED[id]) topOf.set(id, top);
  if (!p.isTradedAway) holders.set(id, [...(holders.get(id) ?? []), holder]);
  else if (holder === tri) firstMove.set(id, when);
  if (when > (lastMove.get(id) ?? "")) lastMove.set(id, when);
}
const owners: Record<string, string> = {};
for (const [id, by] of [...holders].sort(([a], [b]) => a.localeCompare(b))) {
  if (by.length !== 1) throw new Error(`${id} is listed with ${by.join(" and ")}`);
  const own = id.split("-")[0];
  let holder = by[0];
  if ((lastMove.get(id) ?? "") > AS_OF) { // moved since: back to where it was
    if ((firstMove.get(id) ?? "") > AS_OF) holder = own;
    else if (!CORRECTIONS[id]) throw new Error(`${id} had moved before ${AS_OF} and has again since: say who held it in CORRECTIONS`);
    console.log(`  ${id}: traded ${lastMove.get(id)}, so still with ${CORRECTIONS[id]?.holder ?? holder} (now ${by[0]})`);
  }
  holder = CORRECTIONS[id]?.holder ?? holder;
  if (holder !== own) owners[id] = holder;
}
const guarded = Object.fromEntries([...topOf].filter(([id]) => owners[id]).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(resolve(DIR, "picks.json"), `${JSON.stringify({ asOf: AS_OF, source: "capwages.com", owners, protected: guarded }, null, 1)}\n`);
console.log(`${Object.keys(owners).length} traded picks as of ${AS_OF}; protected firsts: ${Object.entries(guarded).map(([id, top]) => `${id} top ${top} (${owners[id]})`).join(", ")}`);
