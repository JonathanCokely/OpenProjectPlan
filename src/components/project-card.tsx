import { Bot, ChevronUp, GitPullRequestArrow, MapPin } from "lucide-react";
import Link from "next/link";
import { MEMBER_ROLE_LABELS, type OrgRole } from "@/lib/constants";
import { percent } from "@/lib/format";
import { cn } from "@/lib/utils";
import { resolveTerm, type ProjectListItem, type Taxonomy } from "@/server/domain";
import { getT } from "@/server/i18n";
import { CategoryBadge, OrganizationBadge, PrivateBadge, StageBadge } from "./badges";
import { StreetSign } from "./brand";
import { Progress } from "./ui/card";

const ORG_CARD_ROLE_LABELS: Record<OrgRole, string> = {
  owner: "Organization owner",
  admin: "Organization admin",
  member: "Organization member",
};

export async function ProjectCard({
  project,
  taxonomy,
  showRole = false,
  titleOverride,
  summaryOverride,
}: {
  project: ProjectListItem;
  taxonomy: Pick<Taxonomy, "byKey">;
  /** On the dashboard: the person's role on the team or in the organization. */
  showRole?: boolean;
  /** The title and summary in the reader's language, when a translation is ready. */
  titleOverride?: string;
  summaryOverride?: string;
}) {
  const { t, tn, compactCents } = await getT();
  const role = project.role
    ? t(MEMBER_ROLE_LABELS[project.role])
    : project.orgRole
      ? t(ORG_CARD_ROLE_LABELS[project.orgRole])
      : null;
  const neighborhood = project.neighborhood ? resolveTerm(taxonomy, "neighborhood", project.neighborhood).label : null;
  return (
    <Link
      href={`/p/${project.slug}`}
      className="group flex h-full flex-col rounded-xl border border-line bg-card p-5 transition-colors hover:border-ink/45"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <StageBadge stage={resolveTerm(taxonomy, "stage", project.stage)} />
        {project.visibility === "private" ? <PrivateBadge /> : null}
        <CategoryBadge category={resolveTerm(taxonomy, "category", project.category)} />
        {showRole && role ? <span className="ml-auto text-sm font-bold text-muted-foreground">{role}</span> : null}
      </div>
      <h3 className="mt-3 text-xl leading-tight font-extrabold tracking-tight text-balance group-hover:underline group-hover:decoration-2 group-hover:underline-offset-4">
        {titleOverride ?? project.title}
      </h3>
      <ProjectPlace neighborhood={neighborhood} city={project.city} className="mt-2.5" />
      <p className="mt-3 line-clamp-3 flex-1 text-[0.95rem] leading-relaxed text-muted-foreground">
        {summaryOverride || project.summary || t("No summary yet.")}
      </p>
      {project.fundingGoalCents ? (
        <div className="mt-4">
          <p className="mb-1.5 flex items-baseline justify-between gap-2 text-sm">
            <span className="font-bold">{t("{amount} pledged", { amount: compactCents(project.pledgedCents) })}</span>
            <span className="text-muted-foreground">{t("of {amount}", { amount: compactCents(project.fundingGoalCents) })}</span>
          </p>
          <Progress value={percent(project.pledgedCents, project.fundingGoalCents)} label={t("Pledged toward goal")} />
        </div>
      ) : null}
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-3 text-sm text-muted-foreground">
        <span className="flex items-center gap-1">
          <ChevronUp className="size-4" aria-hidden /> {tn(project.votes, "{count} supporter", "{count} supporters")}
        </span>
        <span className="flex items-center gap-1">
          <GitPullRequestArrow className="size-4" aria-hidden /> {tn(project.openProposals, "{count} open proposal", "{count} open proposals")}
        </span>
        {project.organizationName ? (
          <OrganizationBadge name={project.organizationName} />
        ) : (
          <span className="min-w-0 truncate">{t("by {name}", { name: project.ownerName })}</span>
        )}
        {project.agentAccess === "none" && showRole ? (
          <span className="flex items-center gap-1" title={t("AI agents can't see this project")}>
            <Bot className="size-4" aria-hidden />
            <span className="sr-only">{t("AI agents can't see this project")}</span>
            <span aria-hidden>✕</span>
          </span>
        ) : null}
      </div>
    </Link>
  );
}

/** Where a project is: the neighborhood on a street-name blade, then the city. */
export function ProjectPlace({
  neighborhood,
  city,
  address,
  className,
  size = "sm",
}: {
  neighborhood?: string | null;
  city?: string | null;
  address?: string | null;
  className?: string;
  size?: "sm" | "md";
}) {
  const rest = [city, address].filter(Boolean).join(", ");
  if (!neighborhood && !rest) return null;
  return (
    <p className={cn("flex flex-wrap items-center gap-x-2 gap-y-1", className)}>
      {neighborhood ? (
        <StreetSign className={size === "md" ? "text-[0.95rem]" : "text-[0.8rem]"}>{neighborhood}</StreetSign>
      ) : (
        <MapPin className="size-4 text-muted-foreground" aria-hidden />
      )}
      {rest ? <span className={size === "md" ? "text-muted-foreground" : "text-sm text-muted-foreground"}>{rest}</span> : null}
    </p>
  );
}
