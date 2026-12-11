// Unsent shift entries are kept in sessionStorage (this tab only) so a reload
// doesn't lose them. Cleared on a successful save and on sign-out.

const DRAFT_PREFIX = "lunaro:entry-draft:";

export function entryDraftKey(userId: string): string {
  return DRAFT_PREFIX + userId;
}

export function clearEntryDraft(key: string): void {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // Storage blocked (private mode): nothing was saved either.
  }
}

/** Removes every saved entry draft in this tab (used on sign-out). */
export function clearAllEntryDrafts(): void {
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const k = sessionStorage.key(i);
      if (k?.startsWith(DRAFT_PREFIX)) sessionStorage.removeItem(k);
    }
  } catch {
    // ignore
  }
}
