"use client";

import { useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { saveLink } from "./actions";

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="brut-button" disabled={pending}>
      {pending ? "Reading…" : "Save"}
    </button>
  );
}

function Status() {
  const { pending } = useFormStatus();
  return pending ? <p className="font-mono text-sm">Reading the recipe and skipping the life story…</p> : null;
}

/** Paste box: saves as soon as a link is pasted, shared in, or sent by the bookmark button. */
export function PasteForm({ shared }: { shared: string }) {
  const form = useRef<HTMLFormElement>(null);
  const ld = useRef<HTMLInputElement>(null);
  const text = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // The bookmark button puts the page's recipe data after #ld= (or its text
    // after #text=), which never reaches the server in the address; it goes
    // in the form instead.
    const hash = window.location.hash;
    const field = hash.startsWith("#ld=") ? ld.current : hash.startsWith("#text=") ? text.current : null;
    if (field) {
      try {
        field.value = decodeURIComponent(hash.slice(hash.indexOf("=") + 1));
      } catch {}
      history.replaceState(null, "", window.location.pathname + window.location.search);
    }
    if (shared) form.current?.requestSubmit();
  }, [shared]);
  // Page data belongs to the link it came with, not to one typed in later.
  const forget = () => {
    if (ld.current) ld.current.value = "";
    if (text.current) text.current.value = "";
  };

  return (
    <form ref={form} action={saveLink} className="flex flex-col gap-3">
      <input ref={ld} type="hidden" name="ld" />
      <input ref={text} type="hidden" name="text" />
      <label htmlFor="url" className="font-mono text-sm uppercase">
        Paste a recipe link
      </label>
      <div className="flex flex-col gap-3 sm:flex-row">
        <input
          id="url"
          name="url"
          type="url"
          inputMode="url"
          required
          autoFocus
          defaultValue={shared}
          placeholder="https://…"
          className="brut-input flex-1"
          onChange={forget}
          onPaste={(e) => {
            const text = e.clipboardData.getData("text").trim();
            if (/^https?:\/\//.test(text)) {
              e.preventDefault();
              forget();
              e.currentTarget.value = text;
              form.current?.requestSubmit();
            }
          }}
        />
        <SubmitButton />
      </div>
      <Status />
    </form>
  );
}
