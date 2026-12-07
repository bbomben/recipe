"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/** Remembers which address the code was sent to, for typing the code in. */
const EMAIL_COOKIE = "saltbox-login-email";

function safe(next: string) {
  return next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

export async function sendMagicLink(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const next = safe(String(formData.get("next") ?? "/"));
  const back = `&next=${encodeURIComponent(next)}`;
  if (!email) redirect(`/login?error=email${back}`);
  const h = await headers();
  const origin =
    process.env.NEXT_PUBLIC_SITE_URL ||
    `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: `${origin}/auth/confirm?next=${encodeURIComponent(next)}` },
  });
  if (error) {
    // Supabase caps how many sign-in emails go out; say so instead of "try again".
    const wait = error.code === "over_email_send_rate_limit" || error.status === 429;
    redirect(`/login?error=${wait ? "wait" : "send"}${back}`);
  }
  (await cookies()).set(EMAIL_COOKIE, email, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 3600, path: "/login" });
  redirect(`/login?sent=1${back}`);
}

/** Sign in with the code from the email: works in any browser or installed app. */
export async function verifyCode(formData: FormData) {
  const token = String(formData.get("code") ?? "").replace(/\D/g, "");
  const next = safe(String(formData.get("next") ?? "/"));
  const back = `&next=${encodeURIComponent(next)}`;
  const jar = await cookies();
  const email = jar.get(EMAIL_COOKIE)?.value;
  if (!email) redirect(`/login?error=expired${back}`);
  if (!token) redirect(`/login?sent=1&error=code${back}`);
  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ email, token, type: "email" });
  if (error) redirect(`/login?sent=1&error=code${back}`);
  jar.delete({ name: EMAIL_COOKIE, path: "/login" });
  redirect(next);
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
