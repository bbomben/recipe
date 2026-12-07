"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { importRecipe } from "@/lib/import";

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
    .select("id")
    .eq("owner_id", user.id)
    .eq("source_url", url.toString())
    .maybeSingle();
  if (existing) redirect(`/r/${existing.id}`);

  const result = await importRecipe(url.toString());
  const source = new URL(result.finalUrl);
  const base = {
    owner_id: user.id,
    source_url: url.toString(),
    source_name: source.hostname.replace(/^www\./, ""),
  };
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

  const { data, error } = await supabase.from("recipes").insert(row).select("id").single();
  if (error || !data) redirect("/?error=save");
  revalidatePath("/");
  redirect(`/r/${data.id}${result.ok ? "" : "?partial=1"}`);
}

export async function deleteRecipe(formData: FormData) {
  const id = String(formData.get("id"));
  const supabase = await createClient();
  await supabase.from("recipes").delete().eq("id", id);
  revalidatePath("/");
  redirect("/");
}
