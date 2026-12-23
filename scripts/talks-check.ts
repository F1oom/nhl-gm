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
const { useGm, talkFor, askMultFor, withPrice, capUsedFor, nextSeasonRoom } = await import("../src/ui/store.ts");
const { faAsk } = await import("../src/engine/offseason/freeagency.ts");
const { awardPremium } = await import("../src/engine/season/awards.ts");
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
  if (t.status === "signed" && kind === "extend") { // this season stays as it was: the new deal starts next season (fix plan 1.4)
    const x = after.contract?.extension;
    check(after.team === G().teamTri && after.contract?.capHit === p.contract?.capHit && after.contract?.yearsRemaining === p.contract?.yearsRemaining, `${label}: he plays out this season on the deal he has (${money(after.contract?.capHit ?? 0)})`);
    check(!!last && !!x && Math.abs(x.capHit - last.offer.aav) < 1e4 && x.years === last.offer.years, `${label}: and the new deal, on the terms you agreed, is waiting for next season`);
  } else if (t.status === "signed") check(after.team === G().teamTri && !!last && Math.abs((after.contract?.capHit ?? 0) - last.offer.aav) < 1e4 && after.contract?.yearsRemaining === last.offer.years, `${label}: he signs with you, on the terms you offered`);
  else if (t.status === "lost") check(t.rivals.includes(after.team), `${label}: he signs with one of the suitors (${after.team})`);
  else if (t.status === "walked") check(kind === "extend" ? after.team === G().teamTri : after.team === FA_TEAM, `${label}: he walks (${kind === "extend" ? "playing out his deal" : "to the open market"})`);
  check(t.status !== "open" || t.rounds.length === 6, `${label}: talks end one way or another`);
}

G().setTeam("CGY"); // a club with cap room in the base data
const mine = pool().filter((p) => p.team === "CGY" && p.contract && p.contract.yearsRemaining <= 2).sort((a, b) => b.overall - a.overall);
const capUsed = () => capUsedFor("CGY", pool(), G().assignments, "CGY", G().deadCap);
const usedBefore = capUsed();
haggle(mine[0].id, "extend", "Extension");
check(capUsed() === usedBefore, "signing an extension leaves this season's payroll alone");
{ // it has to fit next season's cap, whatever this season's looks like
  const next = pool().filter((p) => p.team === "CGY" && p.id !== mine[0].id && p.contract?.yearsRemaining === 1 && !p.contract.extension && p.pos !== "G").sort((a, b) => b.overall - a.overall)[1]; // (the best of them is the one who refuses, below)
  G().startTalks(next.id, "extend", 1);
  const room = nextSeasonRoom(G(), pool(), next.id), ask = talkFor(G(), next.id, "extend")!.ask;
  const was = G().deadCap;
  useGm.setState({ deadCap: { ...was, CGY: [{ id: -1, name: "test", annual: room - 1_000_000, years: 2 }] } });
  const tight = G().talkOffer(next.id, ask);
  check(!!tight && /next season/.test(tight) && talkFor(G(), next.id, "extend")!.status === "open", `an extension next season's cap can't hold is refused ("${tight}")`);
  useGm.setState({ deadCap: { ...was, CGY: [{ id: -1, name: "test", annual: 90_000_000, years: 1 }] } });
  const full = G().talkOffer(next.id, ask);
  check(full == null && !!pool().find((p) => p.id === next.id)!.contract!.extension, "one that fits next season is fine even with this season's cap full");
  useGm.setState({ deadCap: was });
}
const extended = pool().filter((p) => p.team === "CGY" && p.contract?.extension).map((p) => ({ id: p.id, name: p.name, x: p.contract!.extension! }));

// one who told you in the season he won't re-sign (beta review B-59)
const refuser = pool().filter((p) => p.team === "CGY" && p.id !== mine[0].id && p.contract?.yearsRemaining === 1 && p.contract.expiryStatus === "UFA" && !p.contract.extension).sort((a, b) => b.overall - a.overall)[0];
G().setDemand({ id: refuser.id, name: refuser.name, team: "CGY", year: G().seasonYear, since: 100 });
G().enterOffseason(teams);
G().draftSimRest();
G().openFreeAgency();
const exp = G().fa!.yourExpiring;
{ const now = new Map(pool().map((p) => [p.id, p]));
  const left = extended.filter((e) => now.has(e.id)); // (one may have retired)
  check(left.length > 0 && left.every((e) => { const c = now.get(e.id)!.contract!; return now.get(e.id)!.team === "CGY" && c.capHit === e.x.capHit && c.yearsRemaining === e.x.years && !c.extension && !exp.includes(e.id); }), `come summer the extensions take over (${left.map((e) => `${e.name} ${money(e.x.capHit)} x ${e.x.years}`).join(", ")})`);
}
check(!exp.includes(refuser.id) && pool().find((p) => p.id === refuser.id)?.team === FA_TEAM, `${refuser.name}, who said he'd test free agency, is on the market in July, not on your re-sign list`);
check(/won’t re-sign/.test(G().startTalks(refuser.id, "resign", 1) ?? ""), "and re-signing talks say he won't");
console.log(`\nOffseason: ${exp.length} of your contracts expired`);
const willing = exp.find((id) => !G().startTalks(id, "resign", 1)); // (some would sooner see the market)
check(willing != null, "somebody whose deal ran out will talk");
if (willing != null) haggle(willing, "resign", "Re-signing");
const fas = pool().filter((p) => p.team === FA_TEAM).sort((a, b) => b.overall - a.overall);
{ // the market list's "Asking" is the price talks open at (beta review B-58: it ran up to 11% under)
  const yr = G().fa!.year, off: string[] = [];
  let n = 0;
  for (const p of fas.slice(2, 22)) {
    const mult = askMultFor(G(), p, "fa");
    if (mult == null) continue; // he won't talk to you
    const listed = withPrice(faAsk(p, yr), awardPremium(G().history, p.id, yr).mult * mult).capHit;
    if (G().startTalks(p.id, "fa", 1)) continue;
    n++;
    const opened = talkFor(G(), p.id, "fa")!.opening.aav;
    if (Math.abs(opened - listed) > 50_000) off.push(`${p.name} listed ${money(listed)}, opens ${money(opened)}`);
  }
  check(n >= 10 && off.length === 0, `the free-agent list asks what talks open at (${n} checked${off.length ? "; off: " + off.slice(0, 4).join("; ") : ""})`);
  // and the clubs said to want him aren't the same three for everyone (B-57)
  const sets = new Set(fas.slice(2, 22).map((p) => talkFor(G(), p.id, "fa")?.rivals.join()).filter((x) => x));
  check(sets.size >= 5, `free agents draw interest from different clubs (${sets.size} different sets of suitors among 20)`);
  // nor the same clubs for everyone at a position (B-57 again: 17 of 21 forwards had the same three, every D had Montréal)
  const grp = (pos: string) => (pos === "G" ? "G" : pos === "D" ? "D" : "F");
  for (const p of fas.slice(22, 62)) G().startTalks(p.id, "fa", 1); // (a handful at a position says little)
  const lists = fas.slice(2, 62).map((p) => ({ g: grp(p.pos), r: talkFor(G(), p.id, "fa")?.rivals ?? [] })).filter((x) => x.r.length);
  const worst: string[] = [];
  for (const g of ["F", "D"]) {
    const ls = lists.filter((x) => x.g === g);
    if (ls.length < 5) continue;
    const freq: Record<string, number> = {}, trio: Record<string, number> = {};
    for (const x of ls) { for (const t of x.r) freq[t] = (freq[t] ?? 0) + 1; trio[[...x.r].sort().join()] = (trio[[...x.r].sort().join()] ?? 0) + 1; }
    const top = Object.entries(freq).sort((a, b) => b[1] - a[1])[0], topTrio = Math.max(...Object.values(trio));
    worst.push(`${g}: ${ls.length} lists, ${top[0]} in ${top[1]}, the commonest trio ${topTrio}`);
    check(top[1] <= ls.length * 0.6 && topTrio <= Math.max(2, ls.length * 0.3), `suitors vary within a position (${worst.at(-1)})`);
  }
}
haggle(fas[0].id, "fa", "Free agent");
haggle(fas[1].id, "fa", "Free agent");
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
