import { Download, Settings } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { ContactCard } from "@/components/contact-inbox";
import { buttonClass } from "@/components/ui/button";
import { EmptyState, Skeleton } from "@/components/ui/card";
import { CONTACT_STATUS_LABELS, CONTACT_STATUSES, type ContactStatus } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { deleteContactAction, updateContactAction } from "@/server/actions/contact-actions";
import { listContacts } from "@/server/domain";
import { getT, titleMetadata } from "@/server/i18n";
import { getCtx, loadOrNotFound, requireMember } from "@/server/session";

export const generateMetadata = ({ params }: PageProps<"/[lang]/p/[slug]/contacts">) => titleMetadata(params, "Contacts");

export default function ContactsPage({ params, searchParams }: PageProps<"/[lang]/p/[slug]/contacts">) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Contacts params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Contacts({ params, searchParams }: Pick<PageProps<"/[lang]/p/[slug]/contacts">, "params" | "searchParams">) {
  const { slug } = await params;
  const query = await searchParams;
  const { t } = await getT();
  await requireMember(`/p/${slug}/contacts`);
  const status: ContactStatus | "all" =
    query.status === "all" ? "all" : typeof query.status === "string" && (CONTACT_STATUSES as readonly string[]).includes(query.status) ? (query.status as ContactStatus) : "new";
  const { contacts, counts, project } = await loadOrNotFound(listContacts(await getCtx(), slug, { status }));
  const total = CONTACT_STATUSES.reduce((sum, s) => sum + counts[s], 0);
  const tabs: Array<{ value: ContactStatus | "all"; label: string; count: number }> = [
    ...CONTACT_STATUSES.map((s) => ({ value: s, label: t(CONTACT_STATUS_LABELS[s]), count: counts[s] })),
    { value: "all", label: t("All"), count: total },
  ];

  return (
    <section aria-labelledby="contacts-title">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 id="contacts-title" className="text-2xl font-extrabold tracking-tight sm:text-[1.75rem]">
            {t("Contacts")}
          </h2>
          <p className="mt-1 max-w-2xl text-muted-foreground">
            {t("People who shared their contact information to get involved, or when they pledged or supported the project. Only the project team can see this page; AI agents can't.")}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          {total > 0 ? (
            <a href={`/api/export/project/${slug}?format=contacts`} className={buttonClass({ variant: "outline" })} download>
              <Download aria-hidden /> {t("Download (CSV)")}
            </a>
          ) : null}
          <Link href={`/p/${slug}/settings/access`} className={buttonClass({ variant: "ghost" })}>
            <Settings aria-hidden /> {t("Form settings")}
          </Link>
        </div>
      </div>

      {!project.contactEnabled ? (
        <p className="mt-4 rounded-xl border border-line bg-muted px-4 py-3 text-[0.95rem]">
          {t("The contact form is turned off, so no one new can share their information.")}
        </p>
      ) : null}

      <nav aria-label={t("Filter contacts")} className="-mx-4 mt-5 sm:mx-0">
        <ul className="chip-scroller py-1 pr-10 pl-4 sm:flex-wrap sm:px-0 sm:[mask-image:none]">
          {tabs.map((tab) => (
            <li key={tab.value}>
              <Link
                href={`/p/${slug}/contacts?status=${tab.value}`}
                aria-current={status === tab.value ? "true" : undefined}
                className={cn(
                  "flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 pt-0.5 text-[0.95rem] font-semibold whitespace-nowrap",
                  status === tab.value ? "border-ink bg-ink text-white" : "border-line-strong bg-card hover:border-primary hover:text-primary",
                )}
              >
                {tab.label} <span className={status === tab.value ? "text-white/80" : "text-muted-foreground"}>{tab.count}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <div className="mt-5">
        {contacts.length === 0 ? (
          <EmptyState title={status === "new" ? t("No new contacts.") : t("Nothing here.")}>
            {total === 0 ? t("When someone shares their contact information on the project page, to get involved or with a pledge or their support, they show up here.") : null}
          </EmptyState>
        ) : (
          <ul className="flex flex-col gap-3">
            {contacts.map((contact) => (
              <ContactCard
                key={contact.id}
                contact={{
                  id: contact.id,
                  name: contact.name,
                  email: contact.email,
                  phone: contact.phone,
                  interests: contact.interests,
                  message: contact.message,
                  preferredLanguage: contact.preferredLanguage,
                  neighborhood: contact.neighborhood,
                  status: contact.status,
                  note: contact.note,
                  createdAt: contact.createdAt.toISOString(),
                  handledByName: contact.handledByName,
                  handledAt: contact.handledAt?.toISOString() ?? null,
                  supports: contact.activity.supports,
                  pledges: contact.activity.pledges.map((pledge) => ({ ...pledge, createdAt: pledge.createdAt.toISOString() })),
                }}
                update={updateContactAction.bind(null, slug, contact.id)}
                remove={deleteContactAction.bind(null, slug, contact.id)}
              />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
