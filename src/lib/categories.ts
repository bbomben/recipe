/**
 * The categories a recipe can be filtered by. Meal, diet and main ingredient
 * come from fixed lists so filters stay tidy; cuisine is open-ended.
 *
 * Every import is sorted by the rules below (free and instant). When the AI
 * model reads a recipe it also picks categories, and those win.
 */

export const MEALS = ["breakfast", "main", "side", "soup", "salad", "snack", "dessert", "baking", "drink", "sauce"] as const;
export const DIETS = ["vegetarian", "vegan", "gluten-free", "dairy-free", "high-protein", "low-carb"] as const;
export const MAINS = [
  "chicken", "beef", "pork", "lamb", "fish", "seafood", "eggs", "tofu", "beans", "pasta", "rice", "vegetables", "fruit", "chocolate",
] as const;
export const CUISINES = [
  "american", "british", "caribbean", "chinese", "french", "greek", "indian", "italian", "japanese", "korean", "mediterranean",
  "mexican", "middle eastern", "spanish", "thai", "vietnamese",
] as const;

/** Time is worked out from total_minutes, not stored. */
export const TIMES = [
  { key: "30", label: "Under 30 min" },
  { key: "60", label: "Under 1 hour" },
  { key: "long", label: "Over 1 hour" },
] as const;

export type Categories = { meals: string[]; cuisines: string[]; diets: string[]; mains: string[] };

export const FACETS = [
  { key: "meals", label: "Meal", options: MEALS as readonly string[] },
  { key: "cuisines", label: "Cuisine", options: CUISINES as readonly string[] },
  { key: "diets", label: "Diet", options: DIETS as readonly string[] },
  { key: "mains", label: "Main ingredient", options: MAINS as readonly string[] },
] as const;
export type FacetKey = (typeof FACETS)[number]["key"];

/** Keep only known values (any tidy value for cuisine), lowercase and unique. */
export function cleanCategories(c: Partial<Record<FacetKey, unknown>>): Categories {
  const list = (v: unknown, allowed?: readonly string[], max = 4) =>
    [...new Set((Array.isArray(v) ? v : []).filter((x): x is string => typeof x === "string").map((x) => x.trim().toLowerCase()))]
      .filter((x) => x && x.length <= 30 && (!allowed || allowed.includes(x)))
      .slice(0, max);
  return {
    meals: list(c.meals, MEALS, 3),
    cuisines: list(c.cuisines, undefined, 2).filter((x) => /^[a-z][a-z \-]*$/.test(x)),
    diets: list(c.diets, DIETS, 6),
    mains: list(c.mains, MAINS, 3),
  };
}

const words = (list: string) => new RegExp(`\\b(${list})\\b`, "i");

const MEAT = words("chicken|beef|steak|pork|bacon|ham|prosciutto|pancetta|sausage|chorizo|pepperoni|salami|lamb|mutton|veal|turkey|duck|venison|gelatin|lard|anchov(y|ies)|fish sauce|(chicken|beef|bone) (stock|broth)|meat");
const SEAFOOD = words("salmon|tuna|cod|halibut|tilapia|trout|haddock|snapper|sardines?|mackerel|fish|shrimp|prawns?|scallops?|crab|lobster|mussels|clams|oysters|squid|calamari");
const ANIMAL = words("eggs?|egg yolks?|milk|butter|buttermilk|cream|cheese|parmesan|mozzarella|cheddar|feta|ricotta|yogh?urt|honey|ghee|mayonnaise|mayo|whey");
const DAIRY = words("milk|butter|buttermilk|cream|cheese|parmesan|mozzarella|cheddar|feta|ricotta|yogh?urt|ghee|whey|cr[eè]me fra[iî]che|mascarpone");
const GLUTEN = words("flour|bread|breadcrumbs|panko|pasta|spaghetti|penne|fusilli|rotini|farfalle|macaroni|noodles|couscous|barley|rye|wheat|semolina|tortillas?|pita|crackers|soy sauce|beer|pie crust|puff pastry|phyllo|biscuits?");
const GLUTEN_FREE_HINT = words("gluten[- ]free|almond flour|rice flour|coconut flour|tamari|corn tortillas?");
// A word that says an ingredient isn't really dairy or meat.
const PLANT_SWAP = words("plant[- ]based|vegan|dairy[- ]free|coconut milk|coconut cream|cream of tartar|almond milk|oat milk|soy milk|peanut butter|almond butter|cashew cream|cocoa butter|nut butter|vegan butter");

const MAIN_RULES: [string, RegExp][] = [
  ["chicken", words("chicken")],
  ["beef", words("beef|steak|brisket|ground chuck|sirloin")],
  ["pork", words("pork|bacon|ham|sausage|chorizo|prosciutto|pancetta")],
  ["lamb", words("lamb|mutton")],
  ["fish", words("salmon|tuna|cod|halibut|tilapia|trout|haddock|snapper|sardines?|mackerel|fish fillets?")],
  ["seafood", words("shrimp|prawns?|scallops?|crab|lobster|mussels|clams|oysters|squid|calamari")],
  ["tofu", words("tofu|tempeh|seitan")],
  ["beans", words("beans|chickpeas|lentils|black beans|kidney beans")],
  ["pasta", words("pasta|spaghetti|penne|fusilli|rotini|farfalle|macaroni|linguine|fettuccine|lasagna|orzo|noodles")],
  ["rice", words("rice|risotto|quinoa")],
  ["chocolate", words("chocolate|cocoa")],
  // Only from the title: nearly every recipe has a lemon or an onion in it.
  ["fruit", words("bananas?|apples?|berry|berries|blueberr(y|ies)|strawberr(y|ies)|raspberr(y|ies)|peach(es)?|cherr(y|ies)|mango|pears?|plums?|lemon|lime|citrus|rhubarb")],
  ["vegetables", words("vegetables?|veggies?|zucchini|squash|cauliflower|broccoli|eggplant|aubergine|mushrooms?|spinach|kale|potato(es)?|carrots?|cabbage|sweet potato(es)?")],
];
const TITLE_ONLY = new Set(["fruit", "vegetables"]);

const MEAL_RULES: [string, RegExp][] = [
  ["breakfast", words("breakfast|brunch|pancakes?|waffles?|oatmeal|porridge|granola|french toast|omelett?e|frittata|muffins?")],
  ["dessert", words("desserts?|brownies?|cookies?|cakes?|cupcakes?|pies?|tarts?|pudding|ice cream|fudge|cheesecake|crumble|cobbler|sweets?")],
  ["baking", words("baking|breads?|loaf|muffins?|scones?|biscuits?|rolls|brioche|focaccia|sourdough|bagels?")],
  ["soup", words("soups?|stews?|chowder|bisque|chili|broth")],
  ["salad", words("salads?|slaw")],
  ["side", words("side dish|sides?|side")],
  ["snack", words("snacks?|appetizers?|starters?|dips?|bites|finger food")],
  ["drink", words("drinks?|beverages?|cocktails?|smoothies?|lemonade|latte|tea")],
  ["sauce", words("sauces?|dressings?|condiments?|marinade|salsa|pesto|gravy")],
  ["main", words("main course|main dish|mains?|entr[eé]es?|dinner|lunch|supper")],
];

type Input = {
  title: string;
  tags?: string[];
  ingredients: { text: string }[];
  nutrition?: { protein_g?: number; carbs_g?: number; calories?: number } | null;
};

/** Sort a recipe into categories from its title, the site's own tags, and its ingredients. */
export function categorize(r: Input): Categories {
  const tags = (r.tags ?? []).join(" , ");
  const head = `${r.title} , ${tags}`;
  const ingredients = r.ingredients.map((i) => i.text);

  const meals = MEAL_RULES.filter(([, re]) => re.test(head)).map(([k]) => k);
  // Savoury dishes with a protein, with nothing else to go on, are a main.
  const mainsFound = MAIN_RULES.filter(([, re]) => re.test(r.title)).map(([k]) => k);
  const mains = mainsFound.length ? mainsFound : MAIN_RULES.filter(([k, re]) => !TITLE_ONLY.has(k) && ingredients.some((i) => re.test(i))).map(([k]) => k).slice(0, 2);
  if (!meals.length && mains.some((m) => ["chicken", "beef", "pork", "lamb", "fish", "seafood", "tofu"].includes(m))) meals.push("main");

  const hasEggs = ingredients.some((i) => words("eggs?|egg yolks?").test(i));
  if (!mains.length && hasEggs && meals.includes("breakfast")) mains.push("eggs");

  const notSwap = (i: string) => !PLANT_SWAP.test(i);
  const hasMeat = ingredients.some((i) => MEAT.test(i) && notSwap(i)) || ingredients.some((i) => SEAFOOD.test(i));
  const hasAnimal = ingredients.some((i) => ANIMAL.test(i) && notSwap(i));
  const hasDairy = ingredients.some((i) => DAIRY.test(i) && notSwap(i));
  const hasGluten = ingredients.some((i) => GLUTEN.test(i) && !GLUTEN_FREE_HINT.test(i));

  const diets: string[] = [];
  if (ingredients.length) {
    if (!hasMeat) diets.push("vegetarian");
    if (!hasMeat && !hasAnimal) diets.push("vegan");
    if (!hasGluten) diets.push("gluten-free");
    if (!hasDairy) diets.push("dairy-free");
  }
  const n = r.nutrition;
  if (n?.protein_g && n.protein_g >= 25) diets.push("high-protein");
  if (typeof n?.carbs_g === "number" && n.carbs_g <= 15 && (n.calories ?? 0) > 100) diets.push("low-carb");

  const cuisines = CUISINES.filter((c) => words(c).test(tags) || words(c).test(r.title)).slice(0, 2);

  return cleanCategories({ meals, cuisines, diets, mains });
}
