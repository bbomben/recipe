import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "./login/actions";
import { PasteForm } from "./paste-form";
import { Bookmarklet } from "./bookmarklet";
import { UploadForm } from "./upload-form";
import { FilterBar } from "./filter-bar";
import { RecipeGrid } from "./recipe-grid";
import { matches, readFilters, activeCount } from "@/lib/filters";

// Per-user pages render on request.
export const instant = false;
// Reading a recipe with the AI model (uploads, and links with no recipe data or that
// block our server) can take a minute or two.
export const maxDuration = 300;

const ERRORS: Record<string, string> = {
  url: "That doesn't look like a link.",
  "upload-empty": "Pick a photo or PDF to upload.",
  "upload-type": "Upload up to 6 photos (JPEG, PNG, WebP, GIF) or a PDF.",
  "upload-size": "That's too big to send. Try fewer photos, or a smaller PDF (under 4 MB).",
  "upload-setup": "Uploads aren't switched on yet: the site needs its Gemini API key.",
  "upload-notrecipe": "Couldn't find a recipe in that. Try a clearer photo of the whole recipe.",
  "upload-unreadable": "Couldn't read a recipe from that. Try a clearer or closer photo.",
  "upload-busy": "The recipe reader is busy. Try again in a minute.",
  "cookbook-name": "Give the new cookbook a name.",
};

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const one = (k: string) => (typeof params[k] === "string" ? (params[k] as string) : undefined);
  const [error, url, text] = [one("error"), one("url"), one("text")];
  const filters = readFilters(params);
  // Links shared into the app arrive as ?url= or inside ?text=.
  const shared = url ?? text?.match(/https?:\/\/\S+/)?.[0] ?? "";
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const [{ data: recipes }, { data: cookbooks }] = await Promise.all([
    supabase
      .from("recipes")
      .select("id, title, source_name, total_minutes, ingredients, meals, cuisines, diets, mains")
      .eq("owner_id", user.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("cookbooks")
      .select("id, title, cookbook_recipes(count)")
      .eq("owner_id", user.id)
      .order("updated_at", { ascending: false }),
  ]);
  const all = recipes ?? [];
  const shown = all.filter((r) => matches(r, filters));
  const filtering = activeCount(filters) > 0;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-10 px-6 py-10">
      <header className="flex items-baseline justify-between border-b-4 border-[var(--ink)] pb-4">
        <h1 className="text-4xl font-black uppercase tracking-tight">Saltbox</h1>
        <form action={signOut}>
          <button className="font-mono text-sm uppercase underline">Sign out</button>
        </form>
      </header>

      <div className="flex flex-col gap-3">
        <PasteForm shared={shared} />
        <UploadForm />
        {error && (
          <p className="font-mono text-sm text-[var(--ember)]">{ERRORS[error] ?? "Couldn't save that one. Try again."}</p>
        )}
      </div>

      {cookbooks && cookbooks.length > 0 && (
        <section className="flex flex-col gap-4">
          <h2 className="font-mono text-sm uppercase">Your cookbooks ({cookbooks.length})</h2>
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            {cookbooks.map((c) => {
              const count = (c.cookbook_recipes as unknown as { count: number }[])?.[0]?.count ?? 0;
              return (
                <li key={c.id}>
                  <Link
                    href={`/c/${c.id}`}
                    className="brut-box flex h-full min-h-28 flex-col justify-between gap-3 border-l-[12px] bg-[var(--butter)] p-4 hover:bg-[#fffaf2]"
                  >
                    <span className="text-lg font-black uppercase leading-tight">{c.title}</span>
                    <span className="font-mono text-xs uppercase">
                      {count} {count === 1 ? "recipe" : "recipes"}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-4">
        <h2 className="font-mono text-sm uppercase">
          Your recipes ({filtering ? `${shown.length} of ${all.length}` : all.length})
        </h2>
        <FilterBar base="/" recipes={all} filters={filters} />
        <RecipeGrid
          mode="library"
          recipes={shown}
          cookbooks={(cookbooks ?? []).map(({ id, title }) => ({ id, title }))}
          empty={
            filtering ? (
              <p className="brut-box bg-[var(--butter)] p-6">
                No recipes match those filters. <Link href="/" className="underline">Clear them</Link>.
              </p>
            ) : (
              <p className="brut-box bg-[var(--butter)] p-6">Nothing saved yet. Paste your first link above.</p>
            )
          }
        />
      </section>

      <Bookmarklet />
    </main>
  );
}
