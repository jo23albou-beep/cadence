/**
 * Disposition des éléments qui se chevauchent dans une colonne de jour :
 * chaque groupe d'éléments qui se recouvrent est réparti en sous-colonnes.
 */
export interface Positioned<T> {
  key: string;
  start: number;
  end: number;
  item: T;
  col: number;
  cols: number;
}

export function layoutColumns<T>(items: { key: string; start: number; end: number; item: T }[]): Positioned<T>[] {
  const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end);
  const out: Positioned<T>[] = [];
  let cluster: Positioned<T>[] = [];
  let columns: number[] = []; // fin du dernier élément de chaque sous-colonne
  let clusterEnd = -1;

  const flush = () => {
    for (const p of cluster) p.cols = columns.length;
    out.push(...cluster);
    cluster = [];
    columns = [];
  };

  for (const it of sorted) {
    if (it.start >= clusterEnd) flush();
    let col = columns.findIndex((end) => end <= it.start);
    if (col === -1) {
      col = columns.length;
      columns.push(it.end);
    } else columns[col] = it.end;
    cluster.push({ ...it, col, cols: 1 });
    clusterEnd = Math.max(clusterEnd, it.end);
  }
  flush();
  return out;
}
