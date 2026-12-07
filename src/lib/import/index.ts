import { aiConfigured, FETCH_PROMPT, PAGE_PROMPT, readRecipe } from "./ai";
import { BlockedError, NotPublicError, fetchPage } from "./fetch";
import { pageText, pageTitle, parseJsonLd, type ParsedRecipe } from "./parse";

export type ImportMethod = "jsonld" | "ai";

export type ImportResult =
  | { ok: true; recipe: ParsedRecipe; finalUrl: string; method: ImportMethod; nutritionFromSite: boolean }
  | { ok: false; reason: string; blocked?: boolean; title?: string; finalUrl: string };

/**
 * Read a recipe from a link. In order: the page's schema.org data; Claude
 * reading the page text when there is none; and, when the site turns our
 * server away, Claude fetching the page itself.
 */
export async function importRecipe(url: string): Promise<ImportResult> {
  let page;
  try {
    page = await fetchPage(url);
  } catch (e) {
    const blocked = e instanceof BlockedError;
    const reason = e instanceof Error ? e.message : "Couldn't open that page.";
    if (e instanceof NotPublicError) return { ok: false, reason, finalUrl: url };
    // Our server was turned away or the page didn't load: let Claude try.
    const viaClaude = await fetchWithClaude(url);
    if (viaClaude) return viaClaude;
    return { ok: false, reason, blocked, finalUrl: url };
  }

  const recipe = parseJsonLd(page.html);
  if (recipe) {
    return { ok: true, recipe, finalUrl: page.finalUrl, method: "jsonld", nutritionFromSite: Boolean(recipe.nutrition) };
  }

  const failed = {
    ok: false as const,
    reason: "No recipe data found on that page.",
    title: pageTitle(page.html),
    finalUrl: page.finalUrl,
  };
  const text = pageText(page.html);
  // A near-empty page is built by JavaScript or is a bot check in disguise.
  if (text.length < 400) return (await fetchWithClaude(page.finalUrl)) ?? { ...failed, blocked: true };
  const ai = await recipeFromText(page.finalUrl, text);
  return ai ?? failed;
}

/** Claude reads the text of a page we already have. */
export async function recipeFromText(url: string, text: string): Promise<ImportResult | undefined> {
  if (!aiConfigured()) return undefined;
  const result = await readRecipe([{ type: "text", text: `${PAGE_PROMPT(url)}\n\n<page>\n${text}\n</page>` }]);
  if (!result.ok) return undefined;
  return { ok: true, recipe: result.recipe, finalUrl: url, method: "ai", nutritionFromSite: result.nutritionFromRecipe };
}

/** Claude fetches the page from Anthropic's servers, for sites that block ours. */
async function fetchWithClaude(url: string): Promise<ImportResult | undefined> {
  if (!aiConfigured()) return undefined;
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return undefined;
  }
  const result = await readRecipe([{ type: "text", text: FETCH_PROMPT(url) }], { fetchHost: host });
  if (!result.ok) return undefined;
  return { ok: true, recipe: result.recipe, finalUrl: url, method: "ai", nutritionFromSite: result.nutritionFromRecipe };
}

/**
 * Read a recipe from JSON-LD blocks the bookmark button copied out of the page
 * the person has open, for sites that won't let our server fetch them.
 */
export function recipeFromBlocks(blocks: string[]): ParsedRecipe | undefined {
  const html = blocks.map((b) => `<script type="application/ld+json">${b}</script>`).join("\n");
  return parseJsonLd(html);
}
