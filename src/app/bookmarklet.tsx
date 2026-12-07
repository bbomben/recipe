"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/** A drag-to-bookmarks button that sends the current page to Saltbox. */
export function Bookmarklet() {
  const origin = useSyncExternalStore(subscribe, () => window.location.origin, () => "");
  if (!origin) return null;
  const href = `javascript:location.href='${origin}/?url='+encodeURIComponent(location.href)`;
  return (
    <aside className="flex flex-col gap-2 border-t-4 border-[var(--ink)] pt-6 font-mono text-sm">
      <p className="uppercase">On a computer?</p>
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
    </aside>
  );
}
