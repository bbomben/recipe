import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { deleteRecipe } from "../../actions";
import { Ingredients } from "./scaler";
import { Filing } from "./filing";
import type { Nutrition, Step } from "@/lib/import/parse";

export const instant = false;

function time(m: number | null) {
  if (!m) return null;
  const h = Math.floor(m / 60);
  return h ? `${h}h${m % 60 ? ` ${m % 60}m` : ""}` : `${m}m`;
}

const MACROS: [keyof Nutrition, string, string][] = [
  ["calories", "Calories", ""],
  ["protein_g", "Protein", "g"],
  ["carbs_g", "Carbs", "g"],
  ["fat_g", "Fat", "g"],
  ["fiber_g", "Fiber", "g"],
  ["sugar_g", "Sugar", "g"],
  ["saturated_fat_g", "Sat. fat", "g"],
  ["sodium_mg", "Sodium", "mg"],
];

export default async function RecipePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ partial?: string }>;
}) {
  const { id } = await params;
  const { partial } = await searchParams;
  const supabase = await createClient();
  const { data: r } = await supabase.from("recipes").select("*").eq("id", id).maybeSingle();
  if (!r) notFound();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const mine = r.owner_id === user?.id;
  const [{ data: cookbooks }, { data: entries }] = mine
    ? await Promise.all([
        supabase.from("cookbooks").select("id, title").eq("owner_id", user!.id).order("title"),
        supabase.from("cookbook_recipes").select("cookbook_id").eq("recipe_id", r.id),
      ])
    : [{ data: [] }, { data: [] }];
  const steps = (r.steps ?? []) as Step[];
  const nutrition = r.nutrition as Nutrition | null;
  const times = [
    ["Prep", time(r.prep_minutes)],
    ["Cook", time(r.cook_minutes)],
    ["Total", time(r.total_minutes)],
    ["Recipe makes", r.servings_label ?? r.servings],
  ].filter(([, v]) => v);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-10 px-6 py-10">
      <header className="flex flex-col gap-4 border-b-4 border-[var(--ink)] pb-6">
        <Link href="/" className="font-mono text-sm uppercase underline">
          ← Saltbox
        </Link>
        <h1 className="text-4xl font-black leading-tight sm:text-5xl">{r.title}</h1>
        {r.source_url && (
          <a href={r.source_url} target="_blank" rel="noreferrer" className="font-mono text-sm underline">
            from {r.source_name}
          </a>
        )}
        {times.length > 0 && (
          <dl className="flex flex-wrap gap-3">
            {times.map(([k, v]) => (
              <div key={String(k)} className="brut-box px-3 py-2 font-mono">
                <dt className="text-xs uppercase">{k}</dt>
                <dd className="font-bold">{String(v)}</dd>
              </div>
            ))}
          </dl>
        )}
      </header>

      {partial === "blocked" ? (
        <p className="brut-box bg-[var(--butter)] p-4">
          We saved the link, but {r.source_name} blocks automatic imports. Open the recipe in your browser and use
          the + Saltbox bookmark button (see the bottom of the home page): it reads the recipe from the page
          you&apos;re looking at and fills this one in. A screenshot upload works too.
        </p>
      ) : partial ? (
        <p className="brut-box bg-[var(--butter)] p-4">
          We saved the link, but couldn&apos;t find a recipe on that page. If you can see one, open it in your
          browser and use the + Saltbox bookmark button, or upload a screenshot from the home page.
        </p>
      ) : null}

      {r.ingredients?.length > 0 && <Ingredients items={r.ingredients} servings={r.servings} />}

      {steps.length > 0 && (
        <section className="flex flex-col gap-4">
          <h2 className="text-2xl font-black uppercase">Steps</h2>
          <ol className="flex flex-col gap-4">
            {steps.map((s, n) => (
              <li key={n} className="flex gap-4">
                <span className="font-mono text-2xl font-black text-[var(--ember)]">{String(n + 1).padStart(2, "0")}</span>
                <div className="flex flex-col gap-1 pt-1">
                  {s.section && (n === 0 || steps[n - 1].section !== s.section) && (
                    <span className="font-mono text-xs uppercase">{s.section}</span>
                  )}
                  <p className="leading-relaxed">{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {nutrition && (
        <section className="flex flex-col gap-4">
          <h2 className="text-2xl font-black uppercase">
            Nutrition <span className="font-mono text-sm font-normal normal-case">per {nutrition.per ?? "serving"}</span>
          </h2>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {MACROS.filter(([k]) => typeof nutrition[k] === "number").map(([k, label, unit]) => (
              <div key={k} className="brut-box p-3 font-mono">
                <dt className="text-xs uppercase">{label}</dt>
                <dd className="text-xl font-bold">
                  {Math.round(nutrition[k] as number)}
                  {unit}
                </dd>
              </div>
            ))}
          </dl>
          <p className="font-mono text-xs">Source: {r.nutrition_source === "site" ? r.source_name : "estimate"}</p>
        </section>
      )}

      {mine && (
        <Filing
          recipe={{ id: r.id, meals: r.meals ?? [], cuisines: r.cuisines ?? [], diets: r.diets ?? [], mains: r.mains ?? [] }}
          cookbooks={cookbooks ?? []}
          inCookbooks={(entries ?? []).map((e) => e.cookbook_id)}
        />
      )}

      {mine && (
      <form action={deleteRecipe} className="border-t-4 border-[var(--ink)] pt-6">
        <input type="hidden" name="id" value={r.id} />
        <button className="font-mono text-sm uppercase underline">Delete this recipe</button>
      </form>
      )}
    </main>
  );
}
