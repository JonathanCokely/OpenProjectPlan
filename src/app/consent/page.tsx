import { eq } from "drizzle-orm";
import { Bot, Check, X } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ConsentButtons } from "@/components/auth-forms";
import { Skeleton } from "@/components/ui/card";
import { siteConfig } from "@/lib/site";
import { db } from "@/server/db";
import { oauthClient } from "@/server/db/schema";
import { getSession } from "@/server/session";

export const metadata: Metadata = { title: "Connect an AI app" };

export default function ConsentPage({ searchParams }: PageProps<"/consent">) {
  return (
    <div className="mx-auto max-w-lg px-4 py-8 sm:py-14">
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Consent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function clientLabel(clientId: string, name: string | null | undefined): string {
  if (name) return name;
  try {
    return new URL(clientId).hostname;
  } catch {
    return "An AI app";
  }
}

async function Consent({ searchParams }: { searchParams: PageProps<"/consent">["searchParams"] }) {
  const params = await searchParams;
  const session = await getSession();
  const query = new URLSearchParams(
    Object.entries(params).flatMap(([key, value]) => (Array.isArray(value) ? value.map((v) => [key, v]) : value ? [[key, value]] : [])),
  ).toString();
  if (!session || session.user.isAnonymous) redirect(`/sign-in?${query}`);

  const clientId = typeof params.client_id === "string" ? params.client_id : "";
  const [client] = clientId
    ? await db.select({ name: oauthClient.name, uri: oauthClient.uri }).from(oauthClient).where(eq(oauthClient.clientId, clientId)).limit(1)
    : [];
  const appName = clientLabel(clientId, client?.name);

  return (
    <div className="rounded-xl border border-line bg-card p-5 sm:p-8">
      <span className="flex size-12 items-center justify-center rounded-xl bg-agent-soft text-agent">
        <Bot className="size-6" aria-hidden />
      </span>
      <h1 className="mt-4 text-2xl font-extrabold tracking-tight">
        Allow {appName} to use {siteConfig.name} as {session.user.name}?
      </h1>
      <p className="mt-2 text-muted-foreground">
        It will act on your behalf through the {siteConfig.name} MCP server.
      </p>
      <ul className="mt-6 flex flex-col gap-3 text-[0.95rem]">
        {[
          "Read projects you can see, including private ones you belong to: plans, roadmaps, proposals, documents, and images",
          "Pull numbers for reports and dashboards",
          "File proposed amendments and post comments in your name, labeled as made by an AI agent",
          "Save documents and upload files in your name, labeled as made by an AI agent. A maintainer approves them before they're shared",
        ].map((item) => (
          <li key={item} className="flex gap-2">
            <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden /> {item}
          </li>
        ))}
        {[
          "Change any plan or share any file directly. A person approves every proposal and file",
          "Make pledges, approve or delete anything, or create projects",
        ].map((item) => (
          <li key={item} className="flex gap-2 text-muted-foreground">
            <X className="mt-0.5 size-4 shrink-0" aria-hidden /> It can&apos;t {item.charAt(0).toLowerCase() + item.slice(1)}
          </li>
        ))}
      </ul>
      <div className="mt-8">
        <ConsentButtons />
      </div>
    </div>
  );
}
