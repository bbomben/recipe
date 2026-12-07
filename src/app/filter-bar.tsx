import Link from "next/link";
import { FACETS, TIMES } from "@/lib/categories";
import { activeCount, counts, toggleHref, type Filterable, type FilterKey, type Filters } from "@/lib/filters";

const GROUPS: { key: FilterKey; label: string; options: { value: string; label: string }[] }[] = [
  ...FACETS.map((f) => ({ key: f.key as FilterKey, label: f.label, options: f.options.map((o) => ({ value: o, label: o })) })),
  { key: "time", label: "Time", options: TIMES.map((t) => ({ value: t.key, label: t.label })) },
];

/**
 * Filter chips for the library. They're plain links that change the address,
 * so they work before the page's scripts load and can be bookmarked. Only
 * options that some recipe has are shown, with how many recipes each would show.
 */
export function FilterBar({ base, recipes, filters }: { base: string; recipes: Filterable[]; filters: Filters }) {
  const n = counts(recipes, filters);
  const active = activeCount(filters);
  const groups = GROUPS.map((g) => ({
    ...g,
    options: g.options.filter((o) => n[g.key].has(o.value) || filters[g.key]?.includes(o.value)),
  })).filter((g) => g.options.length);
  // Cuisines aren't a fixed list: show any the library has.
  const cuisines = groups.find((g) => g.key === "cuisines");
  if (cuisines) {
    for (const v of n.cuisines.keys()) if (!cuisines.options.some((o) => o.value === v)) cuisines.options.push({ value: v, label: v });
  } else if (n.cuisines.size) {
    groups.splice(1, 0, { key: "cuisines", label: "Cuisine", options: [...n.cuisines.keys()].map((v) => ({ value: v, label: v })) });
  }
  if (!groups.length) return null;

  return (
    <details open={active > 0} className="group border-y-4 border-[var(--ink)] py-3">
      <summary className="flex cursor-pointer list-none items-center justify-between font-mono text-sm uppercase">
        <span>
          Filter{active ? ` (${active})` : ""} <span className="inline-block transition-transform group-open:rotate-90">▸</span>
        </span>
        {active > 0 && (
          <Link href={base} className="underline">
            Clear
          </Link>
        )}
      </summary>
      <div className="mt-4 flex flex-col gap-4">
        {groups.map((g) => (
          <div key={g.key} className="flex flex-col gap-2 sm:flex-row sm:items-baseline sm:gap-4">
            <span className="w-36 shrink-0 font-mono text-xs uppercase">{g.label}</span>
            <div className="flex flex-wrap gap-2">
              {g.options.map((o) => {
                const on = filters[g.key]?.includes(o.value);
                const count = n[g.key].get(o.value) ?? 0;
                return (
                  <Link
                    key={o.value}
                    href={toggleHref(base, filters, g.key, o.value)}
                    scroll={false}
                    aria-pressed={on}
                    className={`border-[3px] border-[var(--ink)] px-2.5 py-1 font-mono text-xs uppercase ${
                      on ? "bg-[var(--ink)] text-[var(--paper)]" : count ? "bg-[#fffaf2] hover:bg-[var(--butter)]" : "bg-[#fffaf2] opacity-40"
                    }`}
                  >
                    {o.label} <span className="opacity-60">{count}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </details>
  );
}

