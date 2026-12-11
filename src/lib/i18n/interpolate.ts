export type Vars = Record<string, string | number>;

/** Fills `{name}` placeholders. Unknown placeholders are left as they are. */
export function interpolate(text: string, vars?: Vars): string {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, key: string) => (key in vars ? String(vars[key]) : match));
}
