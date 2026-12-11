import { Search } from "lucide-react";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState, Skeleton } from "@/components/ui/card";
import { Input } from "@/components/ui/form";
import { listPeople } from "@/server/domain";
import { getT, titleMetadata } from "@/server/i18n";
import { getCtx, isSiteAdminEmail, requireSiteAdminPage } from "@/server/session";

export const generateMetadata = ({ params }: PageProps<"/[lang]/admin/people">) => titleMetadata(params, "People");

export default function AdminPeoplePage({ searchParams }: PageProps<"/[lang]/admin/people">) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <People searchParams={searchParams} />
    </Suspense>
  );
}

async function People({ searchParams }: Pick<PageProps<"/[lang]/admin/people">, "searchParams">) {
  await requireSiteAdminPage("/admin/people");
  const { t, tn, date } = await getT();
  const query = await searchParams;
  const q = typeof query.q === "string" ? query.q.trim().slice(0, 100) : "";
  const people = await listPeople(await getCtx(), { query: q });
  return (
    <div className="flex flex-col gap-4">
      <form action="/admin/people" role="search" className="flex w-full gap-2 sm:w-96">
        <Input name="q" defaultValue={q} placeholder={t("Search names and emails")} aria-label={t("Search people")} />
        <Button type="submit" variant="outline" size="icon" aria-label={t("Search")}>
          <Search />
        </Button>
      </form>
      <p className="text-sm text-muted-foreground">{t("Site admins are set with SITE_ADMIN_EMAILS in the site's settings.")}</p>
      {people.length === 0 ? (
        <EmptyState title={t("No one matches.")} />
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
          {people.map((person) => (
            <li key={person.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 sm:px-5">
              <div className="min-w-0 flex-1 basis-56">
                <p className="font-bold">
                  {person.name}
                  {isSiteAdminEmail(person.email) ? <span className="ml-2 text-sm font-semibold text-primary">{t("Site admin")}</span> : null}
                </p>
                <p className="text-sm break-all text-muted-foreground">{person.email}</p>
              </div>
              <p className="text-sm text-muted-foreground">
                {t("Joined {date}", { date: date(person.createdAt) })} · {tn(person.projects, "{count} project", "{count} projects")} ·{" "}
                {tn(person.organizations, "{count} organization", "{count} organizations")}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
