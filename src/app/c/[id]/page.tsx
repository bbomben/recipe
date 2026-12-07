import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { deleteCookbook, updateCookbook } from "../../actions";
import { FilterBar } from "../../filter-bar";
import { RecipeGrid, type GridRecipe } from "../../recipe-grid";
import { activeCount, matches, readFilters } from "@/lib/filters";

export const instant = false;

type Entry = { position: number; added_at: string; recipes: (GridRecipe & { diets: string[]; mains: string[] }) | null };

export default async function CookbookPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const filters = readFilters(await searchParams);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: book } = await supabase
    .from("cookbooks")
    .select(
      "id, owner_id, title, description, cookbook_recipes(position, added_at, recipes(id, title, source_name, total_minutes, ingredients, meals, cuisines, diets, mains))",
    )
    .eq("id", id)
    .maybeSingle();
  if (!book) notFound();
  const mine = book.owner_id === user?.id;
  const all = ((book.cookbook_recipes ?? []) as unknown as Entry[])
    .filter((e) => e.recipes)
    .sort((a, b) => a.added_at.localeCompare(b.added_at) || a.position - b.position)
    .map((e) => e.recipes!);
  const shown = all.filter((r) => matches(r, filters));
  const base = `/c/${book.id}`;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-10 px-6 py-10">
      <header className="flex flex-col gap-4 border-b-4 border-[var(--ink)] pb-6">
        <Link href="/" className="font-mono text-sm uppercase underline">
          ← Saltbox
        </Link>
        <span className="font-mono text-xs uppercase">Cookbook · {all.length} {all.length === 1 ? "recipe" : "recipes"}</span>
        <h1 className="text-4xl font-black uppercase leading-tight sm:text-5xl">{book.title}</h1>
        {book.description && <p className="leading-relaxed">{book.description}</p>}
        {mine && (
          <details className="font-mono text-sm">
            <summary className="cursor-pointer uppercase underline">Rename or delete</summary>
            <form action={updateCookbook} className="mt-4 flex flex-col gap-3">
              <input type="hidden" name="id" value={book.id} />
              <input name="title" defaultValue={book.title} required maxLength={80} className="brut-input" aria-label="Name" />
              <textarea
                name="description"
                defaultValue={book.description ?? ""}
                maxLength={500}
                rows={2}
                placeholder="A line about this cookbook (optional)"
                className="brut-input"
                aria-label="Description"
              />
              <div className="flex items-center justify-between gap-4">
                <button className="brut-button px-4 py-2 text-sm">Save</button>
              </div>
            </form>
            <form action={deleteCookbook} className="mt-4">
              <input type="hidden" name="id" value={book.id} />
              <button className="uppercase underline">Delete this cookbook (your recipes stay in your library)</button>
            </form>
          </details>
        )}
      </header>

      <section className="flex flex-col gap-4">
        {all.length > 3 && <FilterBar base={base} recipes={all} filters={filters} />}
        {mine ? (
          <RecipeGrid
            mode="cookbook"
            cookbookId={book.id}
            recipes={shown}
            empty={<Empty filtering={activeCount(filters) > 0} base={base} />}
          />
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2">
            {shown.map((r) => (
              <li key={r.id}>
                <Link href={`/r/${r.id}`} className="brut-box flex h-full flex-col gap-2 p-4 hover:bg-[var(--butter)]">
                  <span className="text-xl font-bold leading-snug">{r.title}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

function Empty({ filtering, base }: { filtering: boolean; base: string }) {
  return filtering ? (
    <p className="brut-box bg-[var(--butter)] p-6">
      No recipes here match those filters.{" "}
      <Link href={base} className="underline">
        Clear them
      </Link>
      .
    </p>
  ) : (
    <p className="brut-box bg-[var(--butter)] p-6">
      This cookbook is empty. On the{" "}
      <Link href="/" className="underline">
        home page
      </Link>
      , tap “Select → cookbook”, pick some recipes and add them here.
    </p>
  );
}
