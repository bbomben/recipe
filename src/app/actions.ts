"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function saveLink(formData: FormData) {
  const raw = String(formData.get("url") ?? "").trim();
  let url: URL;
  try {
    url = new URL(raw);
    if (!/^https?:$/.test(url.protocol)) throw new Error("protocol");
  } catch {
    redirect("/?error=url");
  }
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Step 2 replaces this with the real importer (ingredients, steps, macros).
  const { error } = await supabase.from("recipes").upsert(
    {
      owner_id: user.id,
      source_url: url.toString(),
      source_name: url.hostname.replace(/^www\./, ""),
      title: url.pathname.split("/").filter(Boolean).pop()?.replace(/[-_]/g, " ") || url.hostname,
      import_method: "manual",
    },
    { onConflict: "owner_id,source_url", ignoreDuplicates: true },
  );
  revalidatePath("/");
  redirect(error ? "/?error=save" : "/?saved=1");
}
