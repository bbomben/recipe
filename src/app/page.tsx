import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "./login/actions";
import { PasteForm } from "./paste-form";
import { Bookmarklet } from "./bookmarklet";
import { UploadForm } from "./upload-form";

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
};

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; url?: string; text?: string }>;
}) {
  const { error, url, text } = await searchParams;
  // Links shared into the app arrive as ?url= or inside ?text=.
  const shared = url ?? text?.match(/https?:\/\/\S+/)?.[0] ?? "";
  const supabase = await createClient();
  const { data: recipes } = await supabase
    .from("recipes")
    .select("id, title, source_name, total_minutes, ingredients")
    .order("created_at", { ascending: false });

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

      <section className="flex flex-col gap-4">
        <h2 className="font-mono text-sm uppercase">Your recipes ({recipes?.length ?? 0})</h2>
        {recipes?.length ? (
          <ul className="grid gap-4 sm:grid-cols-2">
            {recipes.map((r) => (
              <li key={r.id}>
                <Link href={`/r/${r.id}`} className="brut-box flex h-full flex-col gap-2 p-4 hover:bg-[var(--butter)]">
                  <span className="text-xl font-bold leading-snug">{r.title}</span>
                  <span className="mt-auto font-mono text-xs uppercase">
                    {[r.source_name, r.ingredients?.length ? `${r.ingredients.length} ingr.` : null, r.total_minutes ? `${r.total_minutes} min` : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="brut-box bg-[var(--butter)] p-6">Nothing saved yet. Paste your first link above.</p>
        )}
      </section>

      <Bookmarklet />
    </main>
  );
}
