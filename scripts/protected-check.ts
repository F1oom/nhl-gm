/**
 * Protected firsts: a protection costs a pick value, more from a bad club; on lottery night a pick that lands
 * inside it stays home and the next first goes instead; the protection travels with the pick, ends when it's back
 * with its club, and gives way when the club has nothing later to give; and the real ones start a new career.
 *
 * Run:  node --import tsx scripts/protected-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { useGm, tradablePicks } = await import("../src/ui/store.ts");
const { LEAGUE } = await import("../src/ui/league.ts");
const { REAL_PICKS, REAL_PROTECTED } = await import("../src/ui/realPicks.ts");
const { pickValue, firstInstead } = await import("../src/engine/trades.ts");
const { movePicks, settleProtected, keptText } = await import("../src/ui/pickOutlook.ts");
let failed = 0;
const check = (ok: boolean, msg: string) => { console.log(`  ${ok ? "ok  " : "FAIL"} ${msg}`); if (!ok) failed++; };
const G = () => useGm.getState(), tris = LEAGUE.teams.map((t) => t.tri), y = G().seasonYear + 1;

console.log("What they're worth");
const cost = (slot: number, top: number, away = 0) => 1 - pickValue(1, slot, away, top) / pickValue(1, slot, away);
check([0, 1, 2, 3].every((a) => [1, 6, 12, 20, 32].every((s) => [3, 5, 10, 16].every((t, i, all) => cost(s, t, a) > 0 && (i === 0 || pickValue(1, s, a, t) <= pickValue(1, s, a, all[i - 1]))))), "every protection costs something, and a wider one costs more");
check(cost(4, 10) > 0.2 && cost(4, 10) < 0.6 && cost(28, 10) < 0.02, `top-10 protection takes ${(100 * cost(4, 10)).toFixed(0)}% off a bad club's first and ${(100 * cost(28, 10)).toFixed(1)}% off a good one's`);
check(pickValue(1, 2, 0, 16) > pickValue(2, 1), "even a fully protected first beats a second");

console.log("A new career");
const real = Object.entries(REAL_PROTECTED);
check(real.length >= 8 && real.every(([id, top]) => /-R1$/.test(id) && REAL_PICKS[id] && top >= 1 && top <= 16) && real.every(([id, top]) => G().pickTop[id] === top), `it starts with the ${real.length} real protections`);
check(REAL_PROTECTED["EDM-2027-R1"] === 12 && !REAL_PROTECTED["TOR-2027-R1"], "Edmonton's 2027 first is top-12 protected; Toronto's isn't (Toronto only picks who gets it)");
check(tradablePicks(G()).filter((p) => p.top).length === real.length, "the trade market knows them");
{
  const kept = { ...G() };
  useGm.setState({ teamTri: "MTL" });
  await new Promise((r) => setTimeout(r, 50));
  const key = [...mem.keys()].find((k) => k.startsWith("nhl-gm-v1"));
  const raw = key && localStorage.getItem(key);
  if (raw) { const o = JSON.parse(raw); delete o.state.pickTop; localStorage.setItem(key!, JSON.stringify(o)); await useGm.persist.rehydrate(); }
  check(!!raw && G().teamTri === "MTL" && Object.keys(G().pickTop).length === 0, "a career from before has none, and loads");
  useGm.setState(kept, true);
}

console.log("Changing hands");
const st = (pickOwners: Record<string, string> = {}, pickTop: Record<string, number> = {}) => ({ pickOwners, pickTop });
const id = `EDM-${y}-R1`;
let s = movePicks(st(), [{ id, to: "BOS" }], { [id]: 10 });
check(s.pickOwners[id] === "BOS" && s.pickTop[id] === 10, "a club protects its own first in a trade");
s = movePicks(s, [{ id, to: "SEA" }], { [id]: 3 });
check(s.pickOwners[id] === "SEA" && s.pickTop[id] === 10, "traded on, it keeps the protection it had");
s = movePicks(s, [{ id, to: "EDM" }]);
check(s.pickOwners[id] === "EDM" && !(id in s.pickTop), "back with Edmonton, the protection's gone");
G().setTeam("BOS");
useGm.setState({ pickOwners: {}, pickTop: {} });
const mine = `BOS-${y}-R1`;
G().executeTrade({ you: "BOS", partner: "TOR", sendPlayers: [], recvPlayers: [], sendPicks: [mine], recvPicks: [`TOR-${y}-R1`], protect: { [mine]: 5 } });
check(G().pickOwners[mine] === "TOR" && G().pickTop[mine] === 5 && !G().pickTop[`TOR-${y}-R1`], "your trade records the protection on your pick, and only that one");

console.log("Lottery night");
// the worst sixteen in order: the last club in `tris` and so on doesn't matter, only where the lottery leaves them
const night = (owners: (first: string[]) => ReturnType<typeof st>, watch: boolean) => {
  G().resetFranchise(); G().setTeam("BOS"); useGm.setState({ pickOwners: {}, pickTop: {} });
  G().enterOffseason([...tris], 16);
  const d = G().draft!, first = [...d.lottery!.order, ...d.base!.slice(16)];
  const o = owners(first); useGm.setState({ ...o, draft: { ...d, order: d.order.map((t, i) => (i < 32 ? o.pickOwners[`${first[i]}-${y}-R1`] ?? first[i] : t)) } });
  const before = G().draft!.order.slice(0, 32);
  if (watch) G().revealLottery(); else G().draftAdvance();
  return { first, before, d: G().draft!, s: G() };
};
const other = (f: string[], ...not: string[]) => f.find((t) => !not.includes(t) && t !== "BOS")!;
for (const watch of [true, false]) {
  let holder = "";
  const n = night((f) => { holder = other(f, f[3], f[11]); return st({ [`${f[3]}-${y}-R1`]: holder, [`${f[11]}-${y}-R1`]: holder }, { [`${f[3]}-${y}-R1`]: 10, [`${f[11]}-${y}-R1`]: 10 }); }, watch);
  const home = n.first[3], gone = n.first[11];
  check(n.before[3] === holder && n.d.order[3] === home && n.s.pickOwners[`${home}-${y + 1}-R1`] === holder, `${watch ? "watched" : "skipped"}: the 4th pick, top-10 protected, stays home and next year's first goes`);
  check(n.d.order[11] === holder && (n.s.pickOwners[`${gone}-${y + 1}-R1`] ?? gone) === gone, "the 12th pick, protected the same, changes hands");
  check(!Object.keys(n.s.pickTop).length && n.d.kept?.length === 1 && n.d.order.length === 224, "both protections are used up");
  if (watch) console.log(`       ${keptText(n.d.kept![0])}`);
}
{
  let holder = "";
  const n = night((f) => { holder = other(f, f[0]); const c = f[0]; return st({ [`${c}-${y}-R1`]: holder, [`${c}-${y + 1}-R1`]: "SEA" === c ? "VGK" : "SEA" }, { [`${c}-${y}-R1`]: 3 }); }, true);
  check(n.d.order[0] === n.first[0] && n.s.pickOwners[`${n.first[0]}-${y + 2}-R1`] === holder, "next year's first already gone: the one after goes");
  const m = night((f) => { holder = other(f, f[0]); const c = f[0], x = "SEA" === c ? "VGK" : "SEA"; return st({ [`${c}-${y}-R1`]: holder, ...Object.fromEntries([1, 2, 3].map((k) => [`${c}-${y + k}-R1`, x])) }, { [`${c}-${y}-R1`]: 3 }); }, true);
  check(m.d.order[0] === holder && !m.d.kept?.length && firstInstead(m.s.pickOwners, m.first[0], y) === null, "no later first left: the protection gives way");
}
{
  const d = G().draft!, a = settleProtected(d, G());
  check(a.draft === d, "settling twice changes nothing");
}
console.log(failed ? `${failed} FAILED` : "all checks passed");
process.exit(failed ? 1 : 0);
