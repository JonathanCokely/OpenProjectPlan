import { ChevronUp, GitPullRequestArrow, MapPin } from "lucide-react";
import Link from "next/link";
import type { ProjectListItem } from "@/server/domain";
import { formatCompactCents, percent, pluralize } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CategoryBadge, PrivateBadge, StageBadge } from "./badges";
import { StreetSign } from "./brand";
import { Progress } from "./ui/card";

export function ProjectCard({ project, role }: { project: ProjectListItem; role?: string }) {
  return (
    <Link
      href={`/p/${project.slug}`}
      className="group flex h-full flex-col rounded-xl border border-line bg-card p-5 transition-colors hover:border-ink/45"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <StageBadge stage={project.stage} />
        {project.visibility === "private" ? <PrivateBadge /> : null}
        <CategoryBadge category={project.category} />
        {role ? <span className="ml-auto text-sm font-bold text-muted-foreground capitalize">{role}</span> : null}
      </div>
      <h3 className="mt-3 text-xl leading-tight font-extrabold tracking-tight text-balance group-hover:underline group-hover:decoration-2 group-hover:underline-offset-4">
        {project.title}
      </h3>
      <ProjectPlace neighborhood={project.neighborhood} city={project.city} className="mt-2.5" />
      <p className="mt-3 line-clamp-3 flex-1 text-[0.95rem] leading-relaxed text-muted-foreground">
        {project.summary || "No summary yet."}
      </p>
      {project.fundingGoalCents ? (
        <div className="mt-4">
          <p className="mb-1.5 flex items-baseline justify-between gap-2 text-sm">
            <span className="font-bold">{formatCompactCents(project.pledgedCents)} pledged</span>
            <span className="text-muted-foreground">of {formatCompactCents(project.fundingGoalCents)}</span>
          </p>
          <Progress value={percent(project.pledgedCents, project.fundingGoalCents)} label="Pledged toward goal" />
        </div>
      ) : null}
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-3 text-sm text-muted-foreground">
        <span className="flex items-center gap-1">
          <ChevronUp className="size-4" aria-hidden /> {pluralize(project.votes, "supporter")}
        </span>
        <span className="flex items-center gap-1">
          <GitPullRequestArrow className="size-4" aria-hidden /> {pluralize(project.openProposals, "open proposal")}
        </span>
        <span className="min-w-0 truncate">by {project.ownerName}</span>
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
