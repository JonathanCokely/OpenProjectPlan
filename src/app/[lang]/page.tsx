import { Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Signpost } from "@/components/brand";
import { ProjectCard } from "@/components/project-card";
import { buttonClass } from "@/components/ui/button";
import { EmptyState, Skeleton } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { LOCALES, type Locale } from "@/lib/i18n/locales";
import { siteConfig } from "@/lib/site";
import { cn } from "@/lib/utils";
import { getListTranslations, getTaxonomy, listProjects } from "@/server/domain";
import { getLocale, getT } from "@/server/i18n";
import { getCtx } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  // Each language's home page points to the others, so search engines can offer the right one.
  return { alternates: { languages: Object.fromEntries(LOCALES.map((locale: Locale) => [locale, `/${locale}`])) } };
}

export default async function HomePage({ searchParams }: PageProps<"/[lang]">) {
  const { t } = await getT();
  const { region, greetings } = siteConfig;
  return (
    <>
      <section className="overflow-hidden border-b border-line bg-card">
        <div className="mx-auto grid max-w-6xl items-center gap-x-10 gap-y-2 px-4 pt-6 pb-10 md:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] md:py-16">
          <Signpost greetings={greetings} label={t("Welcome, in languages spoken in the neighborhood")} className="md:order-2 md:scale-110" />
          <div>
            <h1 className="text-[2.5rem] leading-[1.02] font-extrabold tracking-[-0.025em] text-balance sm:text-6xl">
              {t("Plans for {place}, made by neighbors.", { place: t(region.shortName) })}
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted-foreground sm:text-xl">
              {t("Share an idea for your block. Improve it with the people who live here. Gather the support, money, and permits to make it real.")}
            </p>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <Link href="/projects/new" className={buttonClass({ size: "lg" })}>
                {t("Start a project")}
              </Link>
              <Link href="#projects" className={buttonClass({ variant: "outline", size: "lg" })}>
                {t("Browse projects")}
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section id="projects" aria-labelledby="projects-heading" className="mx-auto max-w-6xl px-4 py-10 sm:py-14">
        <h2 id="projects-heading" className="text-[1.75rem] leading-tight font-extrabold tracking-tight sm:text-3xl">
          {t("Projects in {place}", { place: t(region.shortName) })}
        </h2>
        <Suspense fallback={<BrowserSkeleton />}>
          <ProjectBrowser searchParams={searchParams} />
        </Suspense>
      </section>

      <HowItWorks />
    </>
  );
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

async function ProjectBrowser({ searchParams }: { searchParams: PageProps<"/[lang]">["searchParams"] }) {
  const params = await searchParams;
  await connection();
  const { t, tn } = await getT();
  const locale = await getLocale();
  const ctx = await getCtx();
  const taxonomy = await getTaxonomy(ctx.db, { locale });
  const query = first(params.q)?.slice(0, 100);
  const category = taxonomy.categories.find((c) => c.key === first(params.category))?.key;
  const stage = taxonomy.stages.find((s) => s.key === first(params.stage))?.key;
  const projects = await listProjects(ctx, { query, category, stage });
  const translated = await getListTranslations(ctx.db, projects, locale);
  const filtered = Boolean(query || category || stage);

  return (
    <>
      <NeighborhoodSigns current={query} neighborhoods={taxonomy.neighborhoods.map((n) => n.label)} />

      <form className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-[minmax(0,1fr)_220px_220px_auto]" role="search" action="/#projects">
        <div className="relative col-span-2 lg:col-span-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            name="q"
            type="search"
            defaultValue={query}
            placeholder={t("Search by name, neighborhood, or street")}
            className="pl-10"
            aria-label={t("Search projects")}
            enterKeyHint="search"
          />
        </div>
        <Select name="category" defaultValue={category ?? ""} aria-label={t("Category")}>
          <option value="">{t("All categories")}</option>
          {taxonomy.categories.map((c) => (
            <option key={c.key} value={c.key}>
              {c.label}
            </option>
          ))}
        </Select>
        <Select name="stage" defaultValue={stage ?? ""} aria-label={t("Stage")}>
          <option value="">{t("Any stage")}</option>
          {taxonomy.stages.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </Select>
        <button type="submit" className={buttonClass({ variant: "secondary", className: "col-span-2 lg:col-span-1" })}>
          {t("Search")}
        </button>
      </form>

      <div className="mt-6 flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-semibold text-muted-foreground" aria-live="polite">
          {filtered
            ? tn(projects.length, "{count} project found", "{count} projects found")
            : tn(projects.length, "{count} public project", "{count} public projects")}
        </p>
        {filtered ? (
          <Link href="/#projects" className="text-sm font-bold text-primary underline-offset-4 hover:underline">
            {t("Clear search")}
          </Link>
        ) : null}
      </div>

      {projects.length === 0 ? (
        <div className="mt-4">
          <EmptyState title={filtered ? t("No projects match that search.") : t("No public projects yet.")}>
            {filtered ? `${t("Try another neighborhood or clear the search.")} ` : null}
            <Link href="/projects/new" className="font-bold text-primary underline-offset-4 hover:underline">
              {filtered ? t("Or start one yourself.") : t("Start the first one.")}
            </Link>
          </EmptyState>
        </div>
      ) : (
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
          {projects.map((project) => (
            <li key={project.id}>
              <ProjectCard
                project={project}
                taxonomy={taxonomy}
                titleOverride={translated.get(project.id)?.title}
                summaryOverride={translated.get(project.id)?.summary}
              />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Quick filters for the neighborhoods this instance serves, styled as street-name blades. */
async function NeighborhoodSigns({ current, neighborhoods }: { current?: string; neighborhoods: string[] }) {
  const { t } = await getT();
  const { shortName } = siteConfig.region;
  const active = neighborhoods.find((name) => name.toLowerCase() === current?.trim().toLowerCase());
  return (
    <nav aria-label={t("Projects by neighborhood")} className="-mx-4 mt-4">
      <ul className="chip-scroller py-1 pr-10 pl-4">
        <li>
          <Link href="/#projects" aria-current={!current ? "true" : undefined} className="street-sign min-h-10 text-[0.95rem]">
            {t("All of {place}", { place: t(shortName) })}
          </Link>
        </li>
        {neighborhoods.map((name) => (
          <li key={name}>
            <Link
              href={`/?q=${encodeURIComponent(name)}#projects`}
              aria-current={active === name ? "true" : undefined}
              className={cn("street-sign min-h-10 text-[0.95rem]")}
            >
              {name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

async function HowItWorks() {
  const { t } = await getT();
  const steps = [
    {
      title: t("Draft the plan"),
      body: t("Start from a guided template: the need, the solution, the site, the budget, and the rules in the way."),
    },
    {
      title: t("Neighbors propose changes"),
      body: t("Anyone with an account can suggest an improvement. You see each change side by side and keep what works."),
    },
    {
      title: t("Rally support"),
      body: t("Share one clear page. Neighbors upvote, comment, and pledge money, time, or help."),
    },
  ];
  return (
    <section aria-labelledby="how-heading" className="border-t border-line bg-card">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:py-16">
        <h2 id="how-heading" className="text-[1.75rem] leading-tight font-extrabold tracking-tight sm:text-3xl">
          {t("How a plan comes together")}
        </h2>
        <ol className="mt-8 grid gap-8 md:grid-cols-3 md:gap-10">
          {steps.map((step, index) => (
            <li key={step.title} className="flex gap-4 md:flex-col md:gap-2">
              <span aria-hidden className="w-8 shrink-0 text-[2.5rem] leading-none font-extrabold text-primary tabular-nums">
                {index + 1}
              </span>
              <div>
                <h3 className="text-xl font-extrabold">{step.title}</h3>
                <p className="mt-1.5 leading-relaxed text-muted-foreground">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-10">
          <Link href="/projects/new" className={buttonClass({ size: "lg", className: "w-full sm:w-auto" })}>
            {t("Start a project")}
          </Link>
        </div>
      </div>
    </section>
  );
}

function BrowserSkeleton() {
  return (
    <div className="mt-5">
      <Skeleton className="h-10 w-full" />
      <Skeleton className="mt-5 h-11 w-full" />
      <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-64" />
        ))}
      </div>
    </div>
  );
}
