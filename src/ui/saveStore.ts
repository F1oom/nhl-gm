/**
 * Where your career is kept.
 *
 * The browser's simple storage (localStorage) holds about 5 MB, and a career outgrows that
 * in about a dozen seasons. So the save lives in the browser's database (IndexedDB),
 * which has room for hundreds of MB. It's read into memory once, before the game starts
 * (openSave, from main.tsx), so the game can read it as quickly as it always has; every
 * change is written to the database a moment later, and at once when the tab is hidden
 * or closed.
 *
 *  - A save from before this (in localStorage) moves across the first time, and the old
 *    copy is cleared once the database has it.
 *  - Where there's no database (the checks, which run in Node, or a browser that blocks
 *    it), the save stays in localStorage, as before.
 *  - If a save ever fails, the game says so (saveProblem), rather than carrying on as if
 *    your career were safe.
 *  - A second table (the shelf) keeps what isn't being played: your other careers and the
 *    copies taken as each season starts (careers.ts). It's read only when asked for.
 */
import type { PersistStorage, StorageValue } from "zustand/middleware";

const DB_NAME = "nhl-gm";
const TABLE = "save";
const SHELF = "shelf";
const DB_VERSION = 2; // 2: the shelf
const PREFIX = "nhl-gm-";
const WRITE_DELAY = 600; // ms after the last change

type Value = string | (() => string); // a thunk is turned into text only when it's written or read
const mem = new Map<string, Value>();
const dirty = new Set<string>();
let db: IDBDatabase | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let stale = false; // another tab updated the database: this one stops writing
let sealed = false; // the save was replaced and the page is about to reload: nothing more is written

// --- trouble, for the page to show ---
let problem: string | null = null;
const listeners = new Set<() => void>();
function setProblem(p: string | null) { if (p === problem) return; problem = p; listeners.forEach((l) => l()); }
export const saveProblem = () => problem;
export function onSaveProblem(l: () => void): () => void { listeners.add(l); return () => listeners.delete(l); }
/** Where the save is kept: "database" once it's moved, "browser storage" where it can't be. */
export const saveHome = () => (db ? "database" : "browser storage");

const local = (): Storage | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };
const text = (k: string): string | null => {
  const v = mem.get(k);
  if (v == null) return null;
  if (typeof v === "string") return v;
  const s = v(); mem.set(k, s); return s;
};

/** Read the save into memory. Call once, before the game's store is loaded. */
export async function openSave(): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  try {
    const d = await new Promise<IDBDatabase>((res, rej) => {
      const r = indexedDB.open(DB_NAME, DB_VERSION);
      r.onupgradeneeded = () => {
        const names = r.result.objectStoreNames;
        if (!names.contains(TABLE)) r.result.createObjectStore(TABLE);
        if (!names.contains(SHELF)) r.result.createObjectStore(SHELF);
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
      r.onblocked = () => rej(new Error("blocked"));
    });
    const rows = await new Promise<[string, string][]>((res, rej) => {
      const out: [string, string][] = [];
      const c = d.transaction(TABLE, "readonly").objectStore(TABLE).openCursor();
      c.onsuccess = () => { const cur = c.result; if (cur) { out.push([String(cur.key), cur.value as string]); cur.continue(); } else res(out); };
      c.onerror = () => rej(c.error);
    });
    for (const [k, v] of rows) mem.set(k, v);

    // a save from before: move it across, then clear the old copy
    const ls = local();
    const old: [string, string][] = [];
    if (ls) for (let i = 0; i < ls.length; i++) { const k = ls.key(i); if (k?.startsWith(PREFIX)) { const v = ls.getItem(k); if (v != null) old.push([k, v]); } }
    if (old.length) {
      if (!rows.length) for (const [k, v] of old) mem.set(k, v);
      if (!rows.length) await write(d, old.map(([k]) => k));
      for (const [k] of old) ls!.removeItem(k);
    }
    db = d;
    // a newer copy of the game opened in another tab: save what's here, then stop, so
    // the two never write over each other
    d.onversionchange = () => {
      void flushSave(); d.close(); db = null; stale = true;
      setProblem("The game was updated in another tab. Reload this tab to keep saving here.");
    };
    // once it's ours, ask the browser to keep it even when space runs low
    navigator.storage?.persist?.().catch(() => {});
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushSave(); });
      addEventListener("pagehide", () => flushSave());
    }
  } catch {
    db = null; // no database: the save stays in localStorage
  }
}

function write(d: IDBDatabase, keys: string[]): Promise<void> {
  return new Promise((res, rej) => {
    const tx = d.transaction(TABLE, "readwrite");
    const st = tx.objectStore(TABLE);
    for (const k of keys) { const v = text(k); if (v == null) st.delete(k); else st.put(v, k); }
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
    tx.onabort = () => rej(tx.error);
  });
}

/** Write any changes to the database now. */
export function flushSave(): Promise<void> {
  if (timer) { clearTimeout(timer); timer = null; }
  if (!db || !dirty.size) return Promise.resolve();
  const keys = [...dirty]; dirty.clear();
  return write(db, keys).then(() => setProblem(null), (e: unknown) => {
    keys.forEach((k) => dirty.add(k));
    const full = e instanceof DOMException && e.name === "QuotaExceededError";
    setProblem(full ? "This browser is out of space for your career." : "Your career couldn’t be saved just now.");
  });
}

function changed(k: string) {
  dirty.add(k);
  if (!timer) timer = setTimeout(() => { timer = null; void flushSave(); }, WRITE_DELAY);
}

/** Stop writing the save (it's just been replaced, and the page reloads next). */
export function sealSave(on = true): void { sealed = on; }

function setValue(k: string, v: Value) {
  if (sealed) return;
  if (db) { mem.set(k, v); changed(k); return; }
  if (stale) { mem.set(k, v); return; }
  const ls = local();
  if (!ls) { mem.set(k, v); return; }
  try { ls.setItem(k, typeof v === "string" ? v : v()); setProblem(null); }
  catch { setProblem("This browser is out of space for your career."); }
}

/** The save, read and written like localStorage (and the same shape, for backups). */
export const saveStorage = {
  get length() { return db ? mem.size : local()?.length ?? mem.size; },
  key(i: number): string | null { return db ? [...mem.keys()][i] ?? null : local()?.key(i) ?? [...mem.keys()][i] ?? null; },
  getItem(k: string): string | null { return db ? text(k) : local()?.getItem(k) ?? text(k); },
  setItem(k: string, v: string): void { setValue(k, v); },
  removeItem(k: string): void {
    if (sealed) return;
    if (db) { mem.delete(k); changed(k); return; }
    if (stale) { mem.delete(k); return; }
    try { local()?.removeItem(k); } catch { /* ignore */ }
    mem.delete(k);
  },
};

/**
 * For the store: the state is turned into text only when it's written, not on every
 * change (a long career's front office is several MB of it).
 */
export function persistStorage<S>(): PersistStorage<S> {
  return {
    getItem: (name) => { const s = saveStorage.getItem(name); if (!s) return null; try { return JSON.parse(s) as StorageValue<S>; } catch { return null; } },
    setItem: (name, value) => setValue(name, () => JSON.stringify(value)),
    removeItem: (name) => saveStorage.removeItem(name),
  };
}

// --- the shelf: other careers and season copies, read and written only when asked ---
const shelfMem = new Map<string, string>(); // where there's no database (the checks)
function shelfTx<T>(mode: IDBTransactionMode, run: (st: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return new Promise((res, rej) => {
    const tx = db!.transaction(SHELF, mode);
    const r = run(tx.objectStore(SHELF));
    tx.oncomplete = () => res(r ? r.result : undefined);
    tx.onerror = () => rej(tx.error);
    tx.onabort = () => rej(tx.error);
  });
}
/** Whether the shelf outlasts this page (it does wherever the save is in the database). */
export const shelfKept = () => !!db;
export async function shelfGet(k: string): Promise<string | null> {
  if (!db) return shelfMem.get(k) ?? null;
  return ((await shelfTx("readonly", (st) => st.get(k) as IDBRequest<string | undefined>)) ?? null) as string | null;
}
export async function shelfPut(k: string, v: string): Promise<void> {
  if (!db) { shelfMem.set(k, v); return; }
  await shelfTx("readwrite", (st) => { st.put(v, k); });
}
export async function shelfDelete(k: string): Promise<void> {
  if (!db) { shelfMem.delete(k); return; }
  await shelfTx("readwrite", (st) => { st.delete(k); });
}
