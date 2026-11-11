/** Matching CapWages contract records to NHL API players: by name and birth date. */
export interface CapRec {
  name: string; last: string; first: string; born: string; pos: string; team: string; status: string; group: string;
  sweater: number | null; capHit: number; years: number; expiry: "UFA" | "RFA" | null; clause: "NMC" | "NTC" | "none"; entryLevel: boolean; nextCapHit: number | null;
  letter?: "C" | "A" | null;
}

const MONTHS: Record<string, string> = { jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06", jul: "07", aug: "08", sep: "09", sept: "09", oct: "10", nov: "11", dec: "12" };

/** "Sep. 2, 1995" -> "1995-09-02" */
export function isoBorn(s: string): string {
  const m = s.match(/([A-Za-z]+)\.?\s+(\d{1,2}),\s*(\d{4})/);
  if (!m) return "";
  const mm = MONTHS[m[1].toLowerCase().slice(0, 4)] ?? MONTHS[m[1].toLowerCase().slice(0, 3)];
  return mm ? `${m[3]}-${mm}-${m[2].padStart(2, "0")}` : "";
}

export const normName = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z]/g, "");

/** Common first-name variants between sources. */
const NICK: Record<string, string> = { alexander: "alex", alexandre: "alex", aleksander: "alex", matthew: "matt", mathew: "matt", michael: "mike", nicholas: "nick", nicolas: "nick", joshua: "josh", zachary: "zach", zack: "zach", jonathan: "jon", christopher: "chris", daniel: "dan", danny: "dan", william: "will", samuel: "sam", maxime: "max", maxim: "max", benjamin: "ben", joseph: "joe", jacob: "jake", thomas: "tom", anthony: "tony", timothy: "tim", mitchell: "mitch", cameron: "cam", gabriel: "gabe", nikolai: "nikolay", evgeny: "evgenii", yegor: "egor", vasily: "vasili", ilya: "ilia", artemi: "artemiy" };
const firstKey = (f: string) => { const n = normName(f); return NICK[n] ?? n; };

export class CapIndex {
  private byNameBorn = new Map<string, CapRec[]>();
  private byLastBorn = new Map<string, CapRec[]>();
  private byName = new Map<string, CapRec[]>();
  used = new Set<CapRec>();
  constructor(recs: CapRec[]) {
    const add = (m: Map<string, CapRec[]>, k: string, r: CapRec) => (m.get(k) ?? m.set(k, []).get(k)!).push(r);
    for (const r of recs) {
      const born = isoBorn(r.born);
      add(this.byNameBorn, `${firstKey(r.first)}|${normName(r.last)}|${born}`, r);
      add(this.byLastBorn, `${normName(r.last)}|${born}`, r);
      add(this.byName, `${firstKey(r.first)}|${normName(r.last)}`, r);
    }
  }
  /** Best match for an NHL player; exact name+birth date first, then last name+birth date, then a unique name. */
  find(first: string, last: string, birthDate: string, team?: string): CapRec | null {
    const pick = (list: CapRec[] | undefined) => {
      if (!list?.length) return null;
      const free = list.filter((r) => !this.used.has(r));
      if (!free.length) return null;
      return free.find((r) => r.team === team) ?? (free.length === 1 ? free[0] : null);
    };
    return pick(this.byNameBorn.get(`${firstKey(first)}|${normName(last)}|${birthDate}`))
      ?? pick(this.byLastBorn.get(`${normName(last)}|${birthDate}`))
      ?? (birthDate ? null : pick(this.byName.get(`${firstKey(first)}|${normName(last)}`)));
  }
}
