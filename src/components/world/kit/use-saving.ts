import { useEffect, useState } from "react";

/** After this long a button works again even when the page never caught up. */
const LONGEST = 8000;

/**
 * A button that saves, from the tap until the page shows it. After the save there is a moment (longer on slow internet)
 * where the page still shows the old row: a second tap there used to answer "someone already did this" next to the good
 * news. seen: the row's own data, a new object each time the page is read again.
 */
export function useSaving(seen: unknown) {
  const [at, setAt] = useState<{ saving: boolean; seen: unknown } | null>(null);
  useEffect(() => {
    if (!at || at.saving) return;
    const t = window.setTimeout(() => setAt(null), LONGEST);
    return () => window.clearTimeout(t);
  }, [at]);
  return {
    busy: at !== null && (at.saving || at.seen === seen),
    begin: () => setAt({ saving: true, seen }),
    /** It did not save: the button works again at once. */
    failed: () => setAt(null),
    /** It saved: the button rests until the page has been read again. */
    saved: () => setAt({ saving: false, seen }),
  };
}
