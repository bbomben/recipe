import { FACETS, type FacetKey } from "./categories";

/** Filters live in the address (?meals=dessert,baking&time=30), so they can be bookmarked and shared. */
export type FilterKey = FacetKey | "time";
export type Filters = Partial<Record<FilterKey, string[]>>;
export const FILTER_KEYS: FilterKey[] = [...FACETS.map((f) => f.key), "time"];

export type Filterable = {
  meals: string[] | null;
  cuisines: string[] | null;
  diets: string[] | null;
  mains: string[] | null;
  total_minutes: number | null;
};

export function readFilters(params: Record<string, string | string[] | undefined>): Filters {
  const out: Filters = {};
  for (const key of FILTER_KEYS) {
    const raw = params[key];
    const values = (Array.isArray(raw) ? raw : raw ? [raw] : []).flatMap((v) => v.split(",")).filter(Boolean);
    if (values.length) out[key] = [...new Set(values)];
  }
  return out;
}

function valuesOf(r: Filterable, key: FilterKey): string[] {
  if (key === "time") {
    // "Under 1 hour" includes the quick ones too.
    const m = r.total_minutes;
    if (!m) return [];
    return m <= 30 ? ["30", "60"] : m <= 60 ? ["60"] : ["long"];
  }
  return r[key] ?? [];
}

/** Any value within a group matches; every group must match. Diets are the exception: a recipe must fit them all. */
export function matches(r: Filterable, filters: Filters, skip?: FilterKey) {
  return FILTER_KEYS.every((key) => {
    const want = filters[key];
    if (!want?.length || key === skip) return true;
    const has = valuesOf(r, key);
    return key === "diets" ? want.every((w) => has.includes(w)) : want.some((w) => has.includes(w));
  });
}

/** How many recipes each option would show, given the other filters. */
export function counts(recipes: Filterable[], filters: Filters) {
  const out = {} as Record<FilterKey, Map<string, number>>;
  for (const key of FILTER_KEYS) {
    const m = new Map<string, number>();
    for (const r of recipes) {
      if (!matches(r, filters, key === "diets" ? undefined : key)) continue;
      for (const v of valuesOf(r, key)) m.set(v, (m.get(v) ?? 0) + 1);
    }
    out[key] = m;
  }
  return out;
}

export function toggleHref(base: string, filters: Filters, key: FilterKey, value: string) {
  const next: Filters = { ...filters };
  const cur = new Set(next[key] ?? []);
  if (cur.has(value)) cur.delete(value);
  else cur.add(value);
  next[key] = [...cur];
  return hrefFor(base, next);
}

export function hrefFor(base: string, filters: Filters) {
  const q = new URLSearchParams();
  for (const key of FILTER_KEYS) if (filters[key]?.length) q.set(key, filters[key]!.join(","));
  const s = q.toString().replace(/%2C/g, ",");
  return s ? `${base}?${s}` : base;
}

export const activeCount = (f: Filters) => FILTER_KEYS.reduce((n, k) => n + (f[k]?.length ?? 0), 0);
