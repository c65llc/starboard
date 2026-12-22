// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// A control that writes a whole list or map back starts from the one it
// shows. Edits are saved one after another, so a second one made before the
// first is in the files would start without it and undo it: rename a file,
// then press Remove on the next. So what is being saved shows at once, and
// the next edit starts from there.

import { useRef, useState } from "preact/hooks";

interface Change<T> {
  id: number;
  apply(now: T): T;
}

/**
 * useOptimistic is saved as it will be once the edits under way are in it,
 * and edit, which starts one: apply is what it does to the value, and saving
 * what writes it, with a promise that ends once it is in the files or
 * refused. One that is refused shows only until then.
 */
export function useOptimistic<T>(saved: T): [shown: T, edit: (apply: (now: T) => T, saving: () => unknown) => void] {
  const [changes, setChanges] = useState<readonly Change<T>[]>([]);
  const made = useRef(0);
  const edit = (apply: (now: T) => T, saving: () => unknown) => {
    const under = saving();
    if (!(under instanceof Promise)) return;
    const id = ++made.current;
    setChanges((now) => [...now, { id, apply }]);
    const end = () => setChanges((now) => now.filter((change) => change.id !== id));
    under.then(end, end);
  };
  return [changes.reduce((now, change) => change.apply(now), saved), edit];
}
