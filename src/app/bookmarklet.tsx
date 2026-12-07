"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * Sends the open page's address, plus its recipe data (schema.org JSON-LD) or
 * its visible text, so sites that block our server still import from the
 * person's own browser.
 */
export function bookmarklet(origin: string) {
  // No recipe data on the page (or it's built by JavaScript): send the text
  // the person can see instead, for the AI model to read.
  const code = `(()=>{var b=[].slice.call(document.querySelectorAll('script[type="application/ld+json"]')).map(function(s){return s.textContent}).filter(function(t){return /Recipe/.test(t)});var h=b.length?'#ld='+encodeURIComponent(JSON.stringify(b)):'#text='+encodeURIComponent((document.body.innerText||'').slice(0,100000));location.href='${origin}/?url='+encodeURIComponent(location.href)+h})()`;
  return `javascript:${code}`;
}

/** A drag-to-bookmarks button that sends the current page to Saltbox. */
export function Bookmarklet() {
  const origin = useSyncExternalStore(subscribe, () => window.location.origin, () => "");
  if (!origin) return null;
  const href = bookmarklet(origin);
  return (
    <aside className="flex flex-col gap-2 border-t-4 border-[var(--ink)] pt-6 font-mono text-sm">
      <p className="uppercase">Site won&apos;t import? Use the bookmark button</p>
      <p>
        Drag this to your bookmarks bar, then click it on any recipe page:{" "}
        <a
          ref={(el) => {
            el?.setAttribute("href", href);
          }}
          className="brut-box inline-block px-3 py-1 font-bold no-underline"
          onClick={(e) => e.preventDefault()}
        >
          + Saltbox
        </a>
      </p>
      <p>
        On a phone: bookmark any page, then edit that bookmark and replace its address with this{" "}
        <button
          type="button"
          className="underline"
          onClick={(e) => {
            navigator.clipboard?.writeText(href);
            e.currentTarget.textContent = "(copied)";
          }}
        >
          (copy)
        </button>
        . Open a recipe and tap the bookmark.
      </p>
    </aside>
  );
}
