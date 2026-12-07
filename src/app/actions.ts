"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { importRecipe, recipeFromBlocks, type ImportResult } from "@/lib/import";

export async function saveLink(formData: FormData) {
  const raw = String(formData.get("url") ?? "").trim();
  const match = raw.match(/https?:\/\/\S+/)?.[0] ?? raw;
  let url: URL;
  try {
    url = new URL(match);
    if (!/^https?:$/.test(url.protocol)) throw new Error("protocol");
  } catch {
    redirect("/?error=url");
  }
  url.hash = "";
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: existing } = await supabase
    .from("recipes")
    .select("id, import_method")
    .eq("owner_id", user.id)
    .eq("source_url", url.toString())
    .maybeSingle();
  // A link saved before without its recipe gets another try; a full one is done.
  if (existing && existing.import_method !== "manual") redirect(`/r/${existing.id}`);

  // The bookmark button sends the page's recipe data along, for sites that
  // block our server. It is the person's own copy of a page they have open.
  const fromPage = pageBlocks(formData.get("ld"));
  const recipe = fromPage ? recipeFromBlocks(fromPage) : undefined;
  const result: ImportResult = recipe
    ? { ok: true, recipe, finalUrl: url.toString(), method: "jsonld" }
    : await importRecipe(url.toString());

  const source = new URL(result.finalUrl);
  const base = {
    owner_id: user.id,
    source_url: url.toString(),
    source_name: source.hostname.replace(/^www\./, ""),
  };
  if (existing && !result.ok) redirect(`/r/${existing.id}?partial=${result.blocked ? "blocked" : "1"}`);
  const row = result.ok
    ? {
        ...base,
        ...result.recipe,
        nutrition_source: result.recipe.nutrition ? "site" : null,
        import_method: result.method,
      }
    : {
        ...base,
        title: result.title ?? source.hostname,
        import_method: "manual",
      };

  const saved = existing
    ? await supabase.from("recipes").update(row).eq("id", existing.id).select("id").single()
    : await supabase.from("recipes").insert(row).select("id").single();
  if (saved.error || !saved.data) redirect("/?error=save");
  revalidatePath("/");
  revalidatePath(`/r/${saved.data.id}`);
  redirect(`/r/${saved.data.id}${result.ok ? "" : `?partial=${result.blocked ? "blocked" : "1"}`}`);
}

/** The bookmark button's JSON-LD blocks, if it sent any. */
function pageBlocks(raw: FormDataEntryValue | null): string[] | undefined {
  if (typeof raw !== "string" || !raw || raw.length > 1_000_000) return undefined;
  try {
    const blocks: unknown = JSON.parse(raw);
    if (!Array.isArray(blocks)) return undefined;
    const strings = blocks.filter((b): b is string => typeof b === "string");
    return strings.length ? strings : undefined;
  } catch {
    return undefined;
  }
}

export async function deleteRecipe(formData: FormData) {
  const id = String(formData.get("id"));
  const supabase = await createClient();
  await supabase.from("recipes").delete().eq("id", id);
  revalidatePath("/");
  redirect("/");
}
