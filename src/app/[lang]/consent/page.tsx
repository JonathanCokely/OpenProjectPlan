import { eq } from "drizzle-orm";
import { Bot, Check, X } from "lucide-react";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ConsentButtons } from "@/components/auth-forms";
import { Skeleton } from "@/components/ui/card";
import { siteConfig } from "@/lib/site";
import { db } from "@/server/db";
import { oauthClient } from "@/server/db/schema";
import { getT, titleMetadata } from "@/server/i18n";
import { getSession } from "@/server/session";

export const generateMetadata = ({ params }: PageProps<"/[lang]/consent">) => titleMetadata(params, "Connect an AI app");

export default function ConsentPage({ searchParams }: PageProps<"/[lang]/consent">) {
  return (
    <div className="mx-auto max-w-lg px-4 py-8 sm:py-14">
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Consent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function clientLabel(clientId: string, name: string | null | undefined, fallback: string): string {
  if (name) return name;
  try {
    return new URL(clientId).hostname;
  } catch {
    return fallback;
  }
}

async function Consent({ searchParams }: { searchParams: PageProps<"/[lang]/consent">["searchParams"] }) {
  const params = await searchParams;
  const { t } = await getT();
  const session = await getSession();
  const query = new URLSearchParams(
    Object.entries(params).flatMap(([key, value]) => (Array.isArray(value) ? value.map((v) => [key, v]) : value ? [[key, value]] : [])),
  ).toString();
  if (!session || session.user.isAnonymous) redirect(`/sign-in?${query}`);

  const clientId = typeof params.client_id === "string" ? params.client_id : "";
  const [client] = clientId
    ? await db.select({ name: oauthClient.name, uri: oauthClient.uri }).from(oauthClient).where(eq(oauthClient.clientId, clientId)).limit(1)
    : [];
  const appName = clientLabel(clientId, client?.name, t("An AI app"));

  return (
    <div className="rounded-xl border border-line bg-card p-5 sm:p-8">
      <span className="flex size-12 items-center justify-center rounded-xl bg-agent-soft text-agent">
        <Bot className="size-6" aria-hidden />
      </span>
      <h1 className="mt-4 text-2xl font-extrabold tracking-tight">
        {t("Allow {app} to use {site} as {name}?", { app: appName, site: siteConfig.name, name: session.user.name })}
      </h1>
      <p className="mt-2 text-muted-foreground">{t("It will act on your behalf through the {site} MCP server.", { site: siteConfig.name })}</p>
      <ul className="mt-6 flex flex-col gap-3 text-[0.95rem]">
        {[
          t("Read projects you can see, including private ones you belong to: plans, roadmaps, proposals, documents, and images"),
          t("Pull numbers for reports and dashboards"),
          t("File proposed amendments and post comments in your name, labeled as made by an AI agent"),
          t("Save documents and upload files in your name, labeled as made by an AI agent. A maintainer approves them before they're shared"),
        ].map((item) => (
          <li key={item} className="flex gap-2">
            <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden /> {item}
          </li>
        ))}
        {[
          t("It can't change any plan or share any file directly. A person approves every proposal and file"),
          t("It can't make pledges, approve or delete anything, or create projects"),
          t("It can't see contact information people share with organizers, or projects whose owners turned AI agents away"),
        ].map((item) => (
          <li key={item} className="flex gap-2 text-muted-foreground">
            <X className="mt-0.5 size-4 shrink-0" aria-hidden /> {item}
          </li>
        ))}
      </ul>
      <p className="mt-6 text-sm text-muted-foreground">{t("You can disconnect it at any time from your account page.")}</p>
      <div className="mt-8">
        <ConsentButtons />
      </div>
    </div>
  );
}
