/** Reads an array item that must exist (the index came from the array itself). */
export function at<T>(items: readonly T[], i: number): T {
  const v = items[i];
  if (v === undefined) throw new RangeError(`No item at ${i}`);
  return v;
}
