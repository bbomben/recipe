"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { importRecipe, recipeFromBlocks, recipeFromText, type ImportResult } from "@/lib/import";
import { IMAGE_TYPES, recipeFromFiles, type UploadFile } from "@/lib/import/upload";
import type { ParsedRecipe } from "@/lib/import/parse";
import { categorize, cleanCategories, FACETS } from "@/lib/categories";

/** A recipe's columns, with its categories: the AI model's when it sorted it, else the rules'. */
function recipeColumns({ categories, ...recipe }: ParsedRecipe) {
  return { ...recipe, ...(categories ?? categorize(recipe)) };
}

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
  // With no recipe data, it sends the page's text for the AI model to read.
  const fromPage = pageBlocks(formData.get("ld"));
  const recipe = fromPage ? recipeFromBlocks(fromPage) : undefined;
  const text = pageTextField(formData.get("text"));
  const result: ImportResult =
    (recipe && {
      ok: true,
      recipe,
      finalUrl: url.toString(),
      method: "jsonld",
      nutritionFromSite: Boolean(recipe.nutrition),
    }) ||
    (text && (await recipeFromText(url.toString(), text))) ||
    (await importRecipe(url.toString()));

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
        ...recipeColumns(result.recipe),
        // Null shows as an estimate.
        nutrition_source: result.recipe.nutrition && result.nutritionFromSite ? "site" : null,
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

/** The page text the bookmark button sent, if any. */
function pageTextField(raw: FormDataEntryValue | null): string | undefined {
  if (typeof raw !== "string") return undefined;
  const text = raw.trim().slice(0, 150_000);
  return text.length >= 200 ? text : undefined;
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

/** Vercel turns away requests over 4.5 MB; the page shrinks photos to fit. */
const MAX_UPLOAD_BYTES = 4_400_000;
const MAX_FILES = 6;

/** Save a recipe read from photos or PDFs the person uploaded. */
export async function uploadRecipe(formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const entries = formData.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  const allowed = [...IMAGE_TYPES, "application/pdf"] as string[];
  if (!entries.length) redirect("/?error=upload-empty");
  if (entries.length > MAX_FILES || entries.some((f) => !allowed.includes(f.type))) redirect("/?error=upload-type");
  if (entries.reduce((n, f) => n + f.size, 0) > MAX_UPLOAD_BYTES) redirect("/?error=upload-size");

  const files: UploadFile[] = await Promise.all(
    entries.map(async (f) => ({ name: f.name, type: f.type, data: Buffer.from(await f.arrayBuffer()) })),
  );
  const result = await recipeFromFiles(files);
  if (!result.ok) redirect(`/?error=upload-${result.reason}`);

  const pdf = files.some((f) => f.type === "application/pdf");
  const { data, error } = await supabase
    .from("recipes")
    .insert({
      owner_id: user.id,
      source_url: null,
      source_name: pdf ? "your PDF" : files.length > 1 ? "your photos" : "your photo",
      ...recipeColumns(result.recipe),
      // A printed nutrition panel counts as the source; otherwise it's an estimate.
      nutrition_source: result.recipe.nutrition && result.nutritionFromRecipe ? "site" : null,
      import_method: "ai",
    })
    .select("id")
    .single();
  if (error || !data) redirect("/?error=save");
  revalidatePath("/");
  redirect(`/r/${data.id}`);
}

export async function deleteRecipe(formData: FormData) {
  const id = String(formData.get("id"));
  const supabase = await createClient();
  await supabase.from("recipes").delete().eq("id", id);
  revalidatePath("/");
  redirect("/");
}

/** Save the categories the person picked on a recipe's page. */
export async function updateCategories(formData: FormData) {
  const id = String(formData.get("id"));
  const picked = Object.fromEntries(
    FACETS.map((f) => [
      f.key,
      formData
        .getAll(f.key)
        .flatMap((v) => String(v).split(","))
        .map((v) => v.trim())
        .filter(Boolean),
    ]),
  );
  const supabase = await createClient();
  await supabase.from("recipes").update(cleanCategories(picked)).eq("id", id);
  revalidatePath("/");
  revalidatePath(`/r/${id}`);
}

async function signedIn() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

const uuids = (raw: FormDataEntryValue[]) =>
  [...new Set(raw.flatMap((v) => String(v).split(",")).filter((v) => /^[0-9a-f-]{36}$/i.test(v)))];

/**
 * Put the chosen recipes in a cookbook: an existing one, or a new one named in
 * the form. Recipes already in it stay where they are; new ones go at the end,
 * in the order they were picked.
 */
export async function addToCookbook(formData: FormData) {
  const { supabase, user } = await signedIn();
  const ids = uuids(formData.getAll("ids"));
  let cookbookId = String(formData.get("cookbook") ?? "");
  const title = String(formData.get("title") ?? "").trim().slice(0, 80);

  if (cookbookId === "new" || !cookbookId) {
    if (!title) redirect("/?error=cookbook-name");
    const { data, error } = await supabase.from("cookbooks").insert({ owner_id: user.id, title }).select("id").single();
    if (error || !data) redirect("/?error=save");
    cookbookId = data.id;
  }
  if (ids.length) {
    await supabase.from("cookbook_recipes").upsert(
      ids.map((recipe_id, n) => ({ cookbook_id: cookbookId, recipe_id, position: n })),
      { onConflict: "cookbook_id,recipe_id", ignoreDuplicates: true },
    );
  }
  revalidatePath("/");
  revalidatePath(`/c/${cookbookId}`);
  redirect(`/c/${cookbookId}`);
}

export async function removeFromCookbook(formData: FormData) {
  const { supabase } = await signedIn();
  const cookbookId = String(formData.get("cookbook"));
  const ids = uuids(formData.getAll("ids"));
  if (ids.length) await supabase.from("cookbook_recipes").delete().eq("cookbook_id", cookbookId).in("recipe_id", ids);
  revalidatePath("/");
  revalidatePath(`/c/${cookbookId}`);
}

export async function updateCookbook(formData: FormData) {
  const { supabase } = await signedIn();
  const id = String(formData.get("id"));
  const title = String(formData.get("title") ?? "").trim().slice(0, 80);
  const description = String(formData.get("description") ?? "").trim().slice(0, 500) || null;
  if (title) await supabase.from("cookbooks").update({ title, description }).eq("id", id);
  revalidatePath("/");
  revalidatePath(`/c/${id}`);
}

export async function deleteCookbook(formData: FormData) {
  const { supabase } = await signedIn();
  const id = String(formData.get("id"));
  // The recipes stay in the library; only the cookbook goes.
  await supabase.from("cookbooks").delete().eq("id", id);
  revalidatePath("/");
  redirect("/");
}

/** From a recipe's page: tick the cookbooks it belongs in. */
export async function setRecipeCookbooks(formData: FormData) {
  const { supabase, user } = await signedIn();
  const recipeId = String(formData.get("id"));
  const wanted = new Set(uuids(formData.getAll("cookbooks")));
  const { data: mine } = await supabase.from("cookbooks").select("id").eq("owner_id", user.id);
  const { data: current } = await supabase.from("cookbook_recipes").select("cookbook_id").eq("recipe_id", recipeId);
  const owned = new Set((mine ?? []).map((c) => c.id));
  const had = new Set((current ?? []).map((c) => c.cookbook_id).filter((id) => owned.has(id)));
  const add = [...wanted].filter((id) => owned.has(id) && !had.has(id));
  const remove = [...had].filter((id) => !wanted.has(id));
  if (add.length) {
    await supabase
      .from("cookbook_recipes")
      .upsert(add.map((cookbook_id) => ({ cookbook_id, recipe_id: recipeId, position: 0 })), {
        onConflict: "cookbook_id,recipe_id",
        ignoreDuplicates: true,
      });
  }
  if (remove.length) await supabase.from("cookbook_recipes").delete().eq("recipe_id", recipeId).in("cookbook_id", remove);
  const title = String(formData.get("title") ?? "").trim().slice(0, 80);
  if (title) {
    const { data } = await supabase.from("cookbooks").insert({ owner_id: user.id, title }).select("id").single();
    if (data) await supabase.from("cookbook_recipes").insert({ cookbook_id: data.id, recipe_id: recipeId, position: 0 });
  }
  revalidatePath("/");
  revalidatePath(`/r/${recipeId}`);
  for (const id of [...add, ...remove]) revalidatePath(`/c/${id}`);
}
