import Link from "next/link";
import { CUISINES, FACETS } from "@/lib/categories";
import { setRecipeCookbooks, updateCategories } from "../../actions";

type Recipe = { id: string; meals: string[]; cuisines: string[]; diets: string[]; mains: string[] };

const chip = "border-[3px] border-[var(--ink)] px-2.5 py-1 font-mono text-xs uppercase";

/** Where a recipe is filed: its categories, and the cookbooks it's in. */
export function Filing({
  recipe,
  cookbooks,
  inCookbooks,
}: {
  recipe: Recipe;
  cookbooks: { id: string; title: string }[];
  inCookbooks: string[];
}) {
  const current = FACETS.flatMap((f) => recipe[f.key].map((v) => ({ key: f.key, v })));
  return (
    <section className="flex flex-col gap-6 border-t-4 border-[var(--ink)] pt-6">
      <div className="flex flex-col gap-3">
        <h2 className="text-2xl font-black uppercase">Filed under</h2>
        {current.length ? (
          <div className="flex flex-wrap gap-2">
            {current.map(({ key, v }) => (
              <Link key={`${key}-${v}`} href={`/?${key}=${encodeURIComponent(v)}`} className={`${chip} bg-[#fffaf2] hover:bg-[var(--butter)]`}>
                {v}
              </Link>
            ))}
          </div>
        ) : (
          <p className="font-mono text-sm">Nothing yet.</p>
        )}
        <details className="font-mono text-sm">
          <summary className="cursor-pointer uppercase underline">Edit categories</summary>
          <form action={updateCategories} className="mt-4 flex flex-col gap-4">
            <input type="hidden" name="id" value={recipe.id} />
            {FACETS.map((f) =>
              f.key === "cuisines" ? (
                <label key={f.key} className="flex flex-col gap-2">
                  <span className="text-xs uppercase">{f.label} (comma between two)</span>
                  <input
                    name="cuisines"
                    defaultValue={recipe.cuisines.join(", ")}
                    list="cuisine-list"
                    placeholder="e.g. italian"
                    className="brut-input py-2"
                  />
                  <datalist id="cuisine-list">
                    {CUISINES.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </label>
              ) : (
                <fieldset key={f.key} className="flex flex-col gap-2">
                  <legend className="mb-2 text-xs uppercase">{f.label}</legend>
                  <div className="flex flex-wrap gap-2">
                    {f.options.map((o) => (
                      <label
                        key={o}
                        className={`${chip} cursor-pointer bg-[#fffaf2] has-[:checked]:bg-[var(--ink)] has-[:checked]:text-[var(--paper)] has-[:focus-visible]:outline-2`}
                      >
                        <input type="checkbox" name={f.key} value={o} defaultChecked={recipe[f.key].includes(o)} className="sr-only" />
                        {o}
                      </label>
                    ))}
                  </div>
                </fieldset>
              ),
            )}
            <div>
              <button className="brut-button px-4 py-2 text-sm">Save categories</button>
            </div>
          </form>
        </details>
      </div>

      <div className="flex flex-col gap-3">
        <h2 className="text-2xl font-black uppercase">Cookbooks</h2>
        <form action={setRecipeCookbooks} className="flex flex-col gap-3">
          <input type="hidden" name="id" value={recipe.id} />
          {cookbooks.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {cookbooks.map((c) => (
                <label
                  key={c.id}
                  className={`${chip} cursor-pointer bg-[#fffaf2] has-[:checked]:bg-[var(--butter)] has-[:focus-visible]:outline-2`}
                >
                  <input type="checkbox" name="cookbooks" value={c.id} defaultChecked={inCookbooks.includes(c.id)} className="mr-1.5 accent-[var(--ember)]" />
                  {c.title}
                </label>
              ))}
            </div>
          )}
          <div className="flex flex-col gap-3 sm:flex-row">
            <input name="title" maxLength={80} placeholder="New cookbook name (optional)" className="brut-input flex-1 py-2" />
            <button className="brut-button px-4 py-2 text-sm">Save</button>
          </div>
        </form>
      </div>
    </section>
  );
}
