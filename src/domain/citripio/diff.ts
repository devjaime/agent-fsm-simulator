export interface DiffLine {
  kind: "same" | "add" | "del";
  text: string;
}

const MAX_CELLS = 4_000_000;

/** Line diff by longest common subsequence. Very large inputs fall back to "all replaced". */
export function diffLines(before: string, after: string): DiffLine[] {
  const a = before.replace(/\n$/, "").split("\n");
  const b = after.replace(/\n$/, "").split("\n");
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const n = endA - start;
  const m = endB - start;
  const out: DiffLine[] = a.slice(0, start).map((text) => ({ kind: "same", text }));
  if (n * m > MAX_CELLS) {
    for (let i = start; i < endA; i++) out.push({ kind: "del", text: a[i] });
    for (let j = start; j < endB; j++) out.push({ kind: "add", text: b[j] });
  } else {
    const w = m + 1;
    const len = new Uint32Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        len[i * w + j] = a[start + i] === b[start + j] ? len[(i + 1) * w + j + 1] + 1 : Math.max(len[(i + 1) * w + j], len[i * w + j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && a[start + i] === b[start + j]) {
        out.push({ kind: "same", text: a[start + i] });
        i++;
        j++;
      } else if (i < n && (j === m || len[(i + 1) * w + j] >= len[i * w + j + 1])) out.push({ kind: "del", text: a[start + i++] });
      else out.push({ kind: "add", text: b[start + j++] });
    }
  }
  return [...out, ...a.slice(endA).map((text): DiffLine => ({ kind: "same", text }))];
}
