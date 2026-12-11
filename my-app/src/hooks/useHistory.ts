import { useEffect, useState } from "react";
import {
  addEntry,
  createEntry,
  getBrowserStorage,
  loadHistory,
  removeEntry,
  saveHistory,
  STORAGE_KEY,
  type CreateEntryInput,
  type HistoryEntry,
  type SaveProblem,
} from "../lib/history";

const storage = getBrowserStorage();

// Recent codes backed by localStorage, synced across tabs. Works in memory
// for the session when storage is blocked or full.
export interface HistoryApi {
  items: HistoryEntry[];
  /** Why history is not being saved, or null when it is */
  problem: SaveProblem | null;
  /** Save the design; false for an unknown type */
  remember: (input: Omit<CreateEntryInput, "now" | "id">) => boolean;
  remove: (id: string) => boolean;
  clear: () => boolean;
}

export default function useHistory(): HistoryApi {
  const [items, setItems] = useState(() => loadHistory(storage));
  const [problem, setProblem] = useState<SaveProblem | null>(storage ? null : "unavailable");

  // Another tab changed the history
  useEffect(() => {
    if (!storage) return undefined;
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY || e.key === null) setItems(loadHistory(storage));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // The freshest list: storage first, so two open tabs don't overwrite each other
  const latest = (): HistoryEntry[] => (storage && !problem ? loadHistory(storage) : items);

  const commit = (next: HistoryEntry[]): boolean => {
    const result = saveHistory(storage, next);
    setItems(result.items);
    setProblem(result.ok ? null : result.reason);
    return result.ok;
  };

  const remember: HistoryApi["remember"] = ({ typeId, values, style }) => {
    const entry = createEntry({ typeId, values, style });
    if (!entry) return false;
    commit(addEntry(latest(), entry));
    return true; // kept at least in memory; `problem` explains when storage failed
  };

  const remove = (id: string) => commit(removeEntry(latest(), id));
  const clear = () => commit([]);

  return { items, problem, remember, remove, clear };
}
