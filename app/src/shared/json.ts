/** Pembaca aman untuk jsonb dari fungsi database (bertipe unknown). */
export const field = (v: unknown, k: string): unknown =>
  typeof v === "object" && v !== null ? Reflect.get(v, k) : undefined;
export const text = (v: unknown) => (typeof v === "string" ? v : null);
export const number = (v: unknown) => (typeof v === "number" ? v : null);
export const list = (v: unknown, k: string): unknown[] => {
  const found = field(v, k);
  return Array.isArray(found) ? found : [];
};
