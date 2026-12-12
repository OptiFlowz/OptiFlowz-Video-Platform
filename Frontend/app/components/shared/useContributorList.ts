import { useCallback, useMemo, useState } from "react";

type Contributor = { id: string; name: string; image_url?: string };

// Roles are saved as unordered lists of IDs. Removing and re-adding the
// same person should leave the editor clean, even if the order changed.
function samePeople(current: Contributor[], saved: Contributor[]) {
  if (current === saved) return true;
  if (current.length !== saved.length) return false;
  const counts = new Map<string, number>();
  for (const { id } of saved) counts.set(id, (counts.get(id) ?? 0) + 1);
  for (const { id } of current) {
    const count = counts.get(id);
    if (!count) return false;
    counts.set(id, count - 1);
  }
  return true;
}

export function useContributorList() {
  const [items, setItems] = useState<Contributor[]>([]);
  const [saved, setSaved] = useState<Contributor[]>([]);
  const modified = useMemo(() => !samePeople(items, saved), [items, saved]);
  const add = useCallback((person: Contributor) => setItems(list => [...list, person]), []);
  const remove = useCallback((id: string) => setItems(list => list.filter(person => person.id !== id)), []);
  const load = useCallback((people: Contributor[]) => {
    setItems(people);
    setSaved(people);
  }, []);

  return { items, modified, add, remove, load, setSaved, discard: () => setItems(saved) };
}
