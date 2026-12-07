import { createClient } from "@/lib/supabase/server";
import { saveLink } from "./actions";
import { signOut } from "./login/actions";

// Per-user pages render on request.
export const instant = false;

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string; url?: string; text?: string }>;
}) {
  const { error, saved, url, text } = await searchParams;
  // Links shared into the app arrive as ?url= or inside ?text=.
  const shared = url ?? text?.match(/https?:\/\/\S+/)?.[0] ?? "";
  const supabase = await createClient();
  const { data: recipes } = await supabase
    .from("recipes")
    .select("id, title, source_name, source_url, created_at")
    .order("created_at", { ascending: false });

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-10 px-6 py-10">
      <header className="flex items-baseline justify-between border-b-4 border-[var(--ink)] pb-4">
        <h1 className="text-4xl font-black uppercase tracking-tight">Saltbox</h1>
        <form action={signOut}>
          <button className="font-mono text-sm uppercase underline">Sign out</button>
        </form>
      </header>

      <form action={saveLink} className="flex flex-col gap-3">
        <label htmlFor="url" className="font-mono text-sm uppercase">
          Paste a recipe link
        </label>
        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            id="url"
            name="url"
            type="url"
            inputMode="url"
            required
            autoFocus
            defaultValue={shared}
            placeholder="https://…"
            className="brut-input flex-1"
          />
          <button type="submit" className="brut-button">
            Save
          </button>
        </div>
        {error && (
          <p className="font-mono text-sm text-[var(--ember)]">
            {error === "url" ? "That doesn't look like a link." : "Couldn't save that one. Try again."}
          </p>
        )}
        {saved && <p className="font-mono text-sm">Saved.</p>}
      </form>

      <section className="flex flex-col gap-4">
        <h2 className="font-mono text-sm uppercase">Your recipes ({recipes?.length ?? 0})</h2>
        {recipes?.length ? (
          <ul className="flex flex-col gap-3">
            {recipes.map((r) => (
              <li key={r.id} className="brut-box p-4">
                <p className="text-xl font-bold capitalize">{r.title}</p>
                <a href={r.source_url ?? "#"} className="font-mono text-sm underline" target="_blank" rel="noreferrer">
                  {r.source_name}
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="brut-box bg-[var(--butter)] p-6">Nothing saved yet. Paste your first link above.</p>
        )}
      </section>
    </main>
  );
}
