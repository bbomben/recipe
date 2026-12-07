import { BlockedError, fetchPage } from "./fetch";
import { pageTitle, parseJsonLd, type ParsedRecipe } from "./parse";

export type ImportResult =
  | { ok: true; recipe: ParsedRecipe; finalUrl: string; method: "jsonld" }
  | { ok: false; reason: string; blocked?: boolean; title?: string; finalUrl: string };

export async function importRecipe(url: string): Promise<ImportResult> {
  let page;
  try {
    page = await fetchPage(url);
  } catch (e) {
    const reason = e instanceof Error ? e.message : "Couldn't open that page.";
    return { ok: false, reason, blocked: e instanceof BlockedError, finalUrl: url };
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

/**
 * Read a recipe from JSON-LD blocks the bookmark button copied out of the page
 * the person has open, for sites that won't let our server fetch them.
 */
export function recipeFromBlocks(blocks: string[]): ParsedRecipe | undefined {
  const html = blocks.map((b) => `<script type="application/ld+json">${b}</script>`).join("\n");
  return parseJsonLd(html);
}
