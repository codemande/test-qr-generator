import { useEffect, useState } from "react";
import {
  addEntry,
  createEntry,
  getBrowserStorage,
  loadHistory,
  removeEntry,
  saveHistory,
  STORAGE_KEY,
} from "../lib/history.js";

const storage = getBrowserStorage();

// Recent codes backed by localStorage, synced across tabs. Works in memory
// for the session when storage is blocked or full.
export default function useHistory() {
  const [items, setItems] = useState(() => loadHistory(storage));
  // "unavailable" | "full" | "error" | null
  const [problem, setProblem] = useState(storage ? null : "unavailable");

  // Another tab changed the history
  useEffect(() => {
    if (!storage) return undefined;
    const onStorage = (e) => {
      if (e.key === STORAGE_KEY || e.key === null) setItems(loadHistory(storage));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // The freshest list: storage first, so two open tabs don't overwrite each other
  const latest = () => (storage && !problem ? loadHistory(storage) : items);

  const commit = (next) => {
    const result = saveHistory(storage, next);
    setItems(result.items);
    setProblem(result.ok ? null : result.reason);
    return result.ok;
  };

  const remember = ({ typeId, values, style }) => {
    const entry = createEntry({ typeId, values, style });
    if (!entry) return false;
    commit(addEntry(latest(), entry));
    return true; // kept at least in memory; `problem` explains when storage failed
  };

  const remove = (id) => commit(removeEntry(latest(), id));
  const clear = () => commit([]);

  return { items, problem, remember, remove, clear };
}
