"use client";

import Link from "next/link";
import { useState } from "react";
import { useFormStatus } from "react-dom";
import { addToCookbook, removeFromCookbook } from "./actions";

export type GridRecipe = {
  id: string;
  title: string;
  source_name: string | null;
  total_minutes: number | null;
  ingredients: unknown[] | null;
  meals: string[] | null;
  cuisines: string[] | null;
};

type Props = {
  recipes: GridRecipe[];
  empty: React.ReactNode;
} & (
  | { mode: "library"; cookbooks: { id: string; title: string }[] }
  | { mode: "cookbook"; cookbookId: string }
);

function meta(r: GridRecipe) {
  return [r.source_name, r.ingredients?.length ? `${r.ingredients.length} ingr.` : null, r.total_minutes ? `${r.total_minutes} min` : null]
    .filter(Boolean)
    .join(" · ");
}

function Submit({ children, disabled }: { children: React.ReactNode; disabled?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="brut-button px-4 py-2 text-sm" disabled={disabled || pending}>
      {pending ? "Saving…" : children}
    </button>
  );
}

/**
 * The recipe cards. "Select" turns them into checkboxes, like picking photos
 * for an album, and a bar at the bottom files the picked ones into a cookbook
 * (or, inside a cookbook, takes them out).
 */
export function RecipeGrid(props: Props) {
  const { recipes, empty } = props;
  const [selecting, setSelecting] = useState(false);
  // Kept in the order they were picked: that's the order they go in the cookbook.
  const [picked, setPicked] = useState<string[]>([]);
  const [target, setTarget] = useState(props.mode === "library" ? (props.cookbooks[0]?.id ?? "new") : "");

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const stop = () => {
    setSelecting(false);
    setPicked([]);
  };

  if (!recipes.length) return <>{empty}</>;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-end gap-4 font-mono text-sm uppercase">
        {selecting && (
          <button
            className="underline"
            onClick={() => setPicked(picked.length === recipes.length ? [] : recipes.map((r) => r.id))}
          >
            {picked.length === recipes.length ? "Select none" : "Select all"}
          </button>
        )}
        <button className="underline" onClick={() => (selecting ? stop() : setSelecting(true))}>
          {selecting ? "Done" : props.mode === "library" ? "Select → cookbook" : "Select"}
        </button>
      </div>

      <ul className={`grid gap-4 sm:grid-cols-2 ${selecting ? "pb-32" : ""}`}>
        {recipes.map((r) => {
          const on = picked.includes(r.id);
          const body = (
            <>
              <span className="text-xl font-bold leading-snug">{r.title}</span>
              {(r.meals?.length || r.cuisines?.length) ? (
                <span className="flex flex-wrap gap-1.5">
                  {[...(r.meals ?? []), ...(r.cuisines ?? [])].slice(0, 3).map((t) => (
                    <span key={t} className="border-2 border-[var(--ink)] px-1.5 font-mono text-[11px] uppercase">
                      {t}
                    </span>
                  ))}
                </span>
              ) : null}
              <span className="mt-auto font-mono text-xs uppercase">{meta(r)}</span>
            </>
          );
          return (
            <li key={r.id}>
              {selecting ? (
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(r.id)}
                  className={`brut-box relative flex h-full w-full flex-col gap-2 p-4 pr-12 text-left ${on ? "bg-[var(--butter)]" : ""}`}
                >
                  <span
                    aria-hidden
                    className={`absolute top-3 right-3 grid h-7 w-7 place-items-center border-[3px] border-[var(--ink)] font-black ${on ? "bg-[var(--ember)] text-[var(--paper)]" : "bg-[#fffaf2]"}`}
                  >
                    {on ? picked.indexOf(r.id) + 1 : ""}
                  </span>
                  {body}
                </button>
              ) : (
                <Link href={`/r/${r.id}`} className="brut-box flex h-full flex-col gap-2 p-4 hover:bg-[var(--butter)]">
                  {body}
                </Link>
              )}
            </li>
          );
        })}
      </ul>

      {selecting && (
        <div className="fixed inset-x-0 bottom-0 z-10 border-t-4 border-[var(--ink)] bg-[var(--paper)]">
          {props.mode === "library" ? (
            <form action={addToCookbook} className="mx-auto flex max-w-3xl flex-wrap items-center gap-3 px-6 py-4">
              <input type="hidden" name="ids" value={picked.join(",")} />
              <span className="font-mono text-sm uppercase">{picked.length} picked → </span>
              <select
                name="cookbook"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                className="brut-input py-2"
                aria-label="Cookbook"
              >
                {props.cookbooks.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
                <option value="new">New cookbook…</option>
              </select>
              {target === "new" && (
                <input name="title" required maxLength={80} placeholder="Cookbook name" className="brut-input min-w-0 flex-1 py-2" />
              )}
              <Submit disabled={!picked.length}>Add</Submit>
            </form>
          ) : (
            <form
              action={async (fd) => {
                await removeFromCookbook(fd);
                stop();
              }}
              className="mx-auto flex max-w-3xl items-center gap-3 px-6 py-4"
            >
              <input type="hidden" name="ids" value={picked.join(",")} />
              <input type="hidden" name="cookbook" value={props.cookbookId} />
              <span className="flex-1 font-mono text-sm uppercase">{picked.length} picked</span>
              <Submit disabled={!picked.length}>Remove from cookbook</Submit>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
