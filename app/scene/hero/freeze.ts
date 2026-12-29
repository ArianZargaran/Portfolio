/**
 * Shared freeze state for the hero motion (WCAG 2.2.2 Pause, Stop, Hide).
 *
 * One store per page. Every pause mechanism (Enter/Space on the focused
 * scene group, the focus-revealed pause button, Esc, and later the F5
 * footer link) toggles this one state, and the player and the reaction
 * queue read it. Freeze is an instant stop: the player holds the current
 * frame, with no easing. A click or tap on the scene never pauses (Ari,
 * Nov 21 2026, t1034u): the pause is keyboard-first (WCAG 2.2.2).
 *
 * N2 (Ari, Nov 22 2026, t1035s5644): a click or tap MAY start a scene the
 * network gate left frozen (`freezeForPage`, never stored), and nothing
 * else: never a pause, and never a resume of a keyboard or control freeze
 * (in memory or stored as `v2:keyboard` / `v2:control`); only the keyboard
 * toggle (or the F5 control) resumes those (`startFromTap`).
 *
 * F3: the state is persisted in localStorage under FREEZE_STORAGE_KEY, so it
 * survives reloads and route changes. If storage is unavailable (private
 * mode, quota, SSR), the state lives in memory for this page only.
 *
 * Storage v2 (tagged values). The key is unchanged; the value says how the
 * freeze was made: `v2:keyboard` (scene group, Esc, the F1 button) or
 * `v2:control` (the F5 control outside the scene). Only tagged v2 values
 * are honoured. The v1 value `"1"` is untagged: the old build wrote it for
 * a background click as well as for the keyboard and can't tell them apart,
 * so on first read it is treated as a legacy click freeze and removed (the
 * visitor gets motion back; a keyboard user re-pauses once with Esc, which
 * is then stored tagged). Any other unknown value is removed the same way.
 *
 * Other tabs (hero polish, Ari t1040s5679): a tagged freeze another tab
 * stores applies here at once (the page store listens for `storage`
 * events; before, only at the next player mount). It only ever freezes:
 * another tab playing (the key removed) never starts this one, and a
 * freeze never loads anything (reduced motion, Save-Data, off laptop and a
 * never-started stored freeze still mount no player).
 */

export const FREEZE_STORAGE_KEY = "hero:frozen";
/** How a persisted freeze was made (storage v2 tag). */
export type FreezeSource = "keyboard" | "control";
export const FREEZE_SOURCES: readonly FreezeSource[] = ["keyboard", "control"];
/** v2 stored value for a freeze made by `source`. */
export const freezeValue = (source: FreezeSource) => `v2:${source}`;
/** The untagged v1 value (click or keyboard; cleared on read). */
export const LEGACY_FREEZE_VALUE = "1";

/** Reads (and migrates) the stored freeze: true only for a tagged v2 value. */
export function readStoredFreeze(storage: StorageLike | undefined): boolean {
  const v = storage?.getItem(FREEZE_STORAGE_KEY);
  if (v === null || v === undefined) return false;
  if (FREEZE_SOURCES.some((s) => v === freezeValue(s))) return true;
  storage?.removeItem(FREEZE_STORAGE_KEY); // v1 "1" (a click freeze) or junk
  return false;
}

export interface FreezeStore {
  get(): boolean;
  /** `source` tags a persisted freeze (storage v2); default keyboard. */
  set(frozen: boolean, source?: FreezeSource): void;
  /**
   * Freeze for this page only, without writing storage (the network gate's
   * "inconclusive -> start frozen", M7). Playing afterwards clears it, and
   * once the visitor has played the scene this page load it no longer
   * freezes (unless a tagged freeze is stored by then).
   */
  freezeForPage(): void;
  /**
   * N2: a click or tap on the scene. Plays the scene only when it is frozen
   * by the network gate alone (and no tagged freeze is in storage, e.g.
   * from another tab); otherwise does nothing. True if it started it.
   */
  startFromTap(): boolean;
  /** Frozen by the network gate only (no user freeze since). */
  gateOnly(): boolean;
  /**
   * Another tab changed the stored freeze: a tagged v2 freeze freezes this
   * page now (a gate freeze becomes a user freeze); anything else, the key
   * removed included, changes nothing (never a start).
   */
  syncStored(): void;
  toggle(source?: FreezeSource): boolean;
  /** Returns an unsubscribe function. */
  subscribe(listener: () => void): () => void;
}

export type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function safeStorage(): StorageLike | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined; // e.g. storage disabled by policy
  }
}

export function createFreezeStore(
  storage: StorageLike | undefined = safeStorage(),
): FreezeStore {
  let frozen = false;
  /** Frozen by the network gate only (no user freeze since). */
  let byGate = false;
  /**
   * The visitor played the scene this page load (a tap on a gate freeze,
   * Enter/Space, F1 or F5). In memory only, never stored: see freezeForPage.
   */
  let started = false;
  try {
    frozen = readStoredFreeze(storage);
  } catch {
    frozen = false;
  }
  const listeners = new Set<() => void>();
  const store: FreezeStore = {
    get: () => frozen,
    set(next, source = "keyboard") {
      // A user freeze over a gate freeze makes it a user freeze (stored).
      if (next === frozen && !(next && byGate)) return;
      byGate = false;
      frozen = next;
      if (!next) started = true;
      try {
        if (next) storage?.setItem(FREEZE_STORAGE_KEY, freezeValue(source));
        else storage?.removeItem(FREEZE_STORAGE_KEY);
      } catch {
        /* in-memory only */
      }
      listeners.forEach((l) => l());
    },
    freezeForPage() {
      if (frozen) return;
      if (started) {
        // Resize refreeze fix (Ari t1038s5660): once the visitor has
        // started the scene this page load, the gate's verdict is not
        // re-applied when motion comes back (the window widens past
        // 1025 px again, or the visitor returns from a hotspot page). A
        // tagged freeze stored since (another tab's Esc / F5) still wins.
        let stored = false;
        try {
          stored = readStoredFreeze(storage);
        } catch {
          /* unreadable: nothing stored to honour */
        }
        if (!stored) return;
        frozen = true;
        listeners.forEach((l) => l());
        return;
      }
      frozen = byGate = true;
      listeners.forEach((l) => l());
    },
    startFromTap() {
      if (!frozen || !byGate) return false;
      try {
        if (readStoredFreeze(storage)) return false;
      } catch {
        /* storage unreadable: the in-memory gate freeze decides */
      }
      frozen = byGate = false;
      started = true;
      listeners.forEach((l) => l());
      return true;
    },
    gateOnly: () => frozen && byGate,
    syncStored() {
      if (frozen && !byGate) return;
      try {
        if (!readStoredFreeze(storage)) return;
      } catch {
        return; // unreadable: nothing to honour
      }
      frozen = true;
      byGate = false;
      listeners.forEach((l) => l());
    },
    toggle(source) {
      store.set(!frozen, source);
      return frozen;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return store;
}

let pageStore: FreezeStore | undefined;
let onStorage: ((e: StorageEvent) => void) | undefined;
/** The page's shared store (created lazily on the client). */
export function heroFreeze(): FreezeStore {
  if (!pageStore) {
    const store = (pageStore = createFreezeStore());
    if (typeof window !== "undefined") {
      // Fired in the OTHER tabs of this origin when one writes storage.
      // A cleared storage (key null) is not listened for: with nothing
      // stored it could never freeze, and nothing here ever starts.
      onStorage = (e) => {
        if (e.key === FREEZE_STORAGE_KEY) store.syncStored();
      };
      window.addEventListener("storage", onStorage);
    }
  }
  return pageStore;
}
/** Tests only: drop the page store so the next call re-reads storage. */
export function resetHeroFreezeForTests(): void {
  if (onStorage) window.removeEventListener("storage", onStorage);
  onStorage = undefined;
  pageStore = undefined;
}

/** Esc must not steal the key from an open dialog, menu or popup. */
export function overlayOpen(doc: Document): boolean {
  return !!doc.querySelector(
    "dialog[open], [aria-modal='true'], [role='menu']:not([hidden]), [role='listbox']:not([hidden]), [aria-expanded='true'], .hh[data-nb^='o']",
  );
}

/** Focus targets that own Esc themselves (form controls and composite widgets). */
export const ESC_OWNER_SELECTOR =
  "input, select, textarea, [contenteditable]:not([contenteditable='false']), dialog, [role='dialog'], [role='alertdialog'], [role='combobox'], [role='listbox'], [role='menu'], [role='menubar'], [role='menuitem'], [role='option'], [role='textbox'], [role='searchbox'], [role='slider'], [role='spinbutton'], [role='grid'], [role='tree'], [role='tablist'], [role='tab'], [aria-modal='true']";

/**
 * Esc pauses the scene only when the scene or the page itself has focus
 * (review N7): focus on the body, inside the scene (frame, hotspots, F1), or
 * on a plain link or button elsewhere. Never while focus is in a form
 * control, dialog or other widget, or while any overlay is open.
 */
export function escAppliesToScene(
  doc: Document,
  scene: Element | null,
): boolean {
  if (overlayOpen(doc)) return false;
  const active = doc.activeElement;
  if (!active || active === doc.body || active === doc.documentElement)
    return true;
  if (active.closest(ESC_OWNER_SELECTOR)) return false;
  if (scene?.parentElement?.contains(active)) return true;
  return active.matches("a[href], button");
}
