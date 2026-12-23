/** True on a phone-width screen (the same 560 px the styles use): for tables that put their key columns first there. */
import { useSyncExternalStore } from "react";

const query = typeof window === "undefined" ? null : window.matchMedia("(max-width: 560px)");
const subscribe = (f: () => void) => { query?.addEventListener("change", f); return () => query?.removeEventListener("change", f); };

export const usePhone = () => useSyncExternalStore(subscribe, () => !!query?.matches, () => false);
