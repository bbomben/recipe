import { fetchPage } from "./fetch";
import { pageTitle, parseJsonLd, type ParsedRecipe } from "./parse";

export type ImportResult =
  | { ok: true; recipe: ParsedRecipe; finalUrl: string; method: "jsonld" }
  | { ok: false; reason: string; title?: string; finalUrl: string };

export async function importRecipe(url: string): Promise<ImportResult> {
  let page;
  try {
    page = await fetchPage(url);
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : "Couldn't open that page.", finalUrl: url };
  }
  const recipe = parseJsonLd(page.html);
  if (recipe) return { ok: true, recipe, finalUrl: page.finalUrl, method: "jsonld" };
  return {
    ok: false,
    reason: "No recipe data found on that page.",
    title: pageTitle(page.html),
    finalUrl: page.finalUrl,
  };
}
