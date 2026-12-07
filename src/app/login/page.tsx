import Link from "next/link";
import { sendMagicLink, verifyCode } from "./actions";

// Per-user pages render on request.
export const instant = false;

const ERRORS: Record<string, string> = {
  email: "Enter your email address.",
  wait: "Too many sign-in emails in a short time. Use the code from the last email below, or wait a few minutes and ask again.",
  send: "Couldn't send the email. Please try again.",
  link: "That sign-in link has expired or was already used. Ask for a new one below.",
  code: "That code didn't work. Check it against the newest email, or ask for a new one.",
  expired: "Ask for a new sign-in email first.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string; error?: string; next?: string }>;
}) {
  const { sent, error, next } = await searchParams;
  const message = error ? (ERRORS[error] ?? ERRORS.send) : null;
  const nextPath = next ?? "/";
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-8 px-6 py-16">
      <h1 className="text-6xl font-black uppercase tracking-tight">Saltbox</h1>
      <p className="text-lg">Paste a recipe link. Keep only what matters.</p>
      {sent ? (
        <form action={verifyCode} className="flex flex-col gap-3">
          <p className="brut-box bg-[var(--butter)] p-4 font-mono">
            Check your email. Tap the link, or type the code from the email here.
          </p>
          <input type="hidden" name="next" value={nextPath} />
          <label htmlFor="code" className="font-mono text-sm uppercase">
            Code
          </label>
          <input
            id="code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9 ]{6,12}"
            required
            className="brut-input tracking-[0.3em]"
            placeholder="123456"
          />
          <button type="submit" className="brut-button">
            Sign in
          </button>
          {message && <p className="font-mono text-sm text-[var(--ember)]">{message}</p>}
          <Link href={`/login?next=${encodeURIComponent(nextPath)}`} className="font-mono text-sm underline">
            Send a new email
          </Link>
        </form>
      ) : (
        <form action={sendMagicLink} className="flex flex-col gap-3">
          <input type="hidden" name="next" value={nextPath} />
          <label htmlFor="email" className="font-mono text-sm uppercase">
            Email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="email"
            className="brut-input"
            placeholder="you@example.com"
          />
          <button type="submit" className="brut-button">
            Send me a sign-in link
          </button>
          {message && <p className="font-mono text-sm text-[var(--ember)]">{message}</p>}
          {error === "wait" && (
            <Link href={`/login?sent=1&next=${encodeURIComponent(nextPath)}`} className="font-mono text-sm underline">
              I have a code
            </Link>
          )}
        </form>
      )}
    </main>
  );
}
