/**
 * Runs contract talks through the store headlessly: an extension, a re-signing
 * and two free agents, offering 90% and then meeting halfway each round.
 *
 * Run:  node --import tsx scripts/talks-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { useGm, talkFor } = await import("../src/ui/store.ts");
const { allPlayers } = await import("../src/ui/league.ts");
const { FA_TEAM } = await import("../src/engine/offseason/freeagency.ts");
const leagueData = (await import("../src/data/generated/league.json")).default;
let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };

const teams = (leagueData as { teams: { tri: string }[] }).teams.map((t) => t.tri);
const pool = () => { const s = useGm.getState(); return allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired }); };
const money = (n: number) => "$" + (n / 1e6).toFixed(2) + "M";
const G = () => useGm.getState();

function haggle(id: number, kind: "extend" | "resign" | "fa", label: string) {
  const p = pool().find((x) => x.id === id)!;
  const err = G().startTalks(id, kind, 1);
  let t = talkFor(G(), id, kind)!;
  console.log(`\n${label}: ${p.name} (${p.pos}, ${p.overall}, age ${p.age}) asks ${money(t.ask.aav)} x ${t.ask.years}${t.rivals.length ? ", suitors: " + t.rivals.join(", ") : ""} ${err ?? ""}`);
  let offer = { aav: t.ask.aav * 0.9, years: t.ask.years };
  for (let i = 0; i < 6 && t.status === "open"; i++) {
    const e = G().talkOffer(id, offer);
    if (e) { console.log("  blocked:", e); break; }
    t = talkFor(G(), id, kind)!;
    const r = t.rounds[t.rounds.length - 1];
    console.log(`  offer ${money(r.offer.aav)} x ${r.offer.years} -> ${r.reply}: ${r.line}`);
    offer = { aav: (offer.aav + t.ask.aav) / 2, years: t.ask.years };
  }
  const after = pool().find((x) => x.id === id)!;
  console.log(`  result: ${t.status}; team ${after.team}; contract ${after.contract ? money(after.contract.capHit) + " x " + after.contract.yearsRemaining : "none"}`);
  const last = t.rounds.at(-1);
  if (t.status === "signed") check(after.team === G().teamTri && !!last && Math.abs((after.contract?.capHit ?? 0) - last.offer.aav) < 1e4 && after.contract?.yearsRemaining === last.offer.years, `${label}: he signs with you, on the terms you offered`);
  else if (t.status === "lost") check(t.rivals.includes(after.team), `${label}: he signs with one of the suitors (${after.team})`);
  else if (t.status === "walked") check(kind === "extend" ? after.team === G().teamTri : after.team === FA_TEAM, `${label}: he walks (${kind === "extend" ? "playing out his deal" : "to the open market"})`);
  check(t.status !== "open" || t.rounds.length === 6, `${label}: talks end one way or another`);
}

G().setTeam("CGY"); // a club with cap room in the base data
const mine = pool().filter((p) => p.team === "CGY" && p.contract && p.contract.yearsRemaining <= 2).sort((a, b) => b.overall - a.overall);
haggle(mine[0].id, "extend", "Extension");

G().enterOffseason(teams);
G().draftSimRest();
G().openFreeAgency();
const exp = G().fa!.yourExpiring;
console.log(`\nOffseason: ${exp.length} of your contracts expired`);
if (exp.length) haggle(exp[0], "resign", "Re-signing");
const fas = pool().filter((p) => p.team === FA_TEAM).sort((a, b) => b.overall - a.overall);
haggle(fas[0].id, "fa", "Free agent");
haggle(fas[1].id, "fa", "Free agent");
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
