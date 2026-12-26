type Without<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** The object without some of its keys; each member of a union keeps its own shape. */
export function uten<T extends object, K extends PropertyKey>(o: T, ...keys: K[]): Without<T, K> {
  return Object.fromEntries(
    Object.entries(o).filter(([k]) => !(keys as PropertyKey[]).includes(k)),
  ) as Without<T, K>;
}
