"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { authClient, isOAuthFlow } from "@/lib/auth-client";
import { Button } from "./ui/button";
import { Field, Input } from "./ui/form";

function safeNext(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/dashboard";
  return value;
}

function ErrorText({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-lg border border-danger-line bg-danger-soft px-3 py-2.5 text-sm font-semibold text-danger">
      {message}
    </p>
  );
}

export function SignInForm() {
  const params = useSearchParams();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const next = safeNext(params.get("next"));
  const query = params.toString();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(async () => {
      setError(null);
      const { error } = await authClient.signIn.email({
        email: String(form.get("email") ?? ""),
        password: String(form.get("password") ?? ""),
      });
      if (error) {
        setError(error.message ?? "We couldn't sign you in. Check your email and password.");
        return;
      }
      // During an AI-app sign-in, Better Auth redirects on to the consent step.
      if (isOAuthFlow()) return;
      router.push(next);
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <ErrorText message={error} />
      <Field label="Email" htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" autoCapitalize="none" required />
      </Field>
      <Field label="Password" htmlFor="password">
        <Input id="password" name="password" type="password" autoComplete="current-password" required minLength={8} />
      </Field>
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </Button>
      <p className="text-center text-[0.95rem] text-muted-foreground">
        New here?{" "}
        <Link href={`/sign-up${query ? `?${query}` : ""}`} className="inline-flex min-h-10 items-center font-bold text-primary hover:underline">
          Create a free account
        </Link>
      </p>
    </form>
  );
}

export function SignUpForm() {
  const params = useSearchParams();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const next = safeNext(params.get("next"));
  const query = params.toString();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(async () => {
      setError(null);
      const { error } = await authClient.signUp.email({
        name: String(form.get("name") ?? "").trim(),
        email: String(form.get("email") ?? ""),
        password: String(form.get("password") ?? ""),
      });
      if (error) {
        setError(error.message ?? "We couldn't create your account.");
        return;
      }
      if (isOAuthFlow()) return;
      router.push(next);
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <ErrorText message={error} />
      <Field label="Your name" htmlFor="name" hint="Shown on your proposals and comments.">
        <Input id="name" name="name" autoComplete="name" required maxLength={80} />
      </Field>
      <Field label="Email" htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" autoCapitalize="none" required />
      </Field>
      <Field label="Password" htmlFor="password" hint="At least 8 characters.">
        <Input id="password" name="password" type="password" autoComplete="new-password" required minLength={8} />
      </Field>
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Creating account…" : "Create account"}
      </Button>
      <p className="text-center text-[0.95rem] text-muted-foreground">
        Already have an account?{" "}
        <Link href={`/sign-in${query ? `?${query}` : ""}`} className="inline-flex min-h-10 items-center font-bold text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}

export function ConsentButtons() {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function decide(accept: boolean) {
    startTransition(async () => {
      setError(null);
      const response = await authClient.$fetch<{ url?: string; redirect?: boolean }>("/oauth2/consent", {
        method: "POST",
        body: { accept },
      });
      if (response.error) {
        setError(response.error.message ?? "Something went wrong. Start the connection again from your AI app.");
        return;
      }
      if (response.data?.url) window.location.href = response.data.url;
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <ErrorText message={error} />
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button size="lg" className="flex-1" disabled={pending} onClick={() => decide(true)}>
          Allow access
        </Button>
        <Button size="lg" variant="outline" className="flex-1" disabled={pending} onClick={() => decide(false)}>
          Deny
        </Button>
      </div>
    </div>
  );
}
