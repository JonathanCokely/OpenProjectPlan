import {
  Bot,
  Bus,
  Construction,
  Home,
  Leaf,
  Lock,
  Palette,
  Shapes,
  Store,
  Trees,
  Utensils,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import {
  CATEGORY_LABELS,
  POLICY_STATUS_LABELS,
  PROPOSAL_STATUS_LABELS,
  STAGE_LABELS,
  type PolicyStatus,
  type ProjectCategory,
  type ProjectStage,
  type ProposalStatus,
} from "@/lib/constants";
import { cn } from "@/lib/utils";

export function Badge({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1 rounded-md border px-2 pt-px text-[0.8rem] leading-none font-bold whitespace-nowrap [&_svg]:size-3.5",
        className,
      )}
    >
      {children}
    </span>
  );
}

// Stages borrow street-sign meanings: white for an idea, blue for information
// and planning, school-zone yellow when help is needed, work-zone orange while
// work is underway, green once it's done.
const stageStyles: Record<ProjectStage, string> = {
  idea: "border-control bg-card text-ink",
  planning: "border-info bg-info text-white",
  seeking_support: "border-support-hover bg-support text-ink",
  in_progress: "border-work bg-work text-ink",
  completed: "border-primary bg-primary text-white",
  paused: "border-line-strong bg-muted text-muted-foreground",
};

export function StageBadge({ stage }: { stage: ProjectStage }) {
  return <Badge className={stageStyles[stage]}>{STAGE_LABELS[stage]}</Badge>;
}

export const CATEGORY_ICONS: Record<ProjectCategory, LucideIcon> = {
  public_space: Trees,
  infrastructure: Construction,
  small_business: Store,
  housing: Home,
  arts_culture: Palette,
  food: Utensils,
  transportation: Bus,
  environment: Leaf,
  other: Shapes,
};

/** Category as a quiet icon and label; color is reserved for stage. */
export function CategoryBadge({ category, className }: { category: ProjectCategory; className?: string }) {
  const Icon = CATEGORY_ICONS[category];
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground", className)}>
      <Icon className="size-4" aria-hidden />
      {CATEGORY_LABELS[category]}
    </span>
  );
}

export function PrivateBadge() {
  return (
    <Badge className="border-ink bg-ink text-white">
      <Lock aria-hidden /> Private
    </Badge>
  );
}

const proposalStyles: Record<ProposalStatus, string> = {
  open: "border-info-line bg-info-soft text-info",
  merged: "border-primary-line bg-primary-soft text-primary",
  rejected: "border-danger-line bg-danger-soft text-danger",
  withdrawn: "border-line bg-muted text-muted-foreground",
};

export function ProposalStatusBadge({ status }: { status: ProposalStatus }) {
  return <Badge className={proposalStyles[status]}>{PROPOSAL_STATUS_LABELS[status]}</Badge>;
}

/** Marks anything an AI agent wrote, so reviewers always know. */
export function AgentBadge({ client }: { client?: string | null }) {
  return (
    <Badge className="border-agent-line bg-agent-soft text-agent">
      <Bot aria-hidden /> {client ? `AI agent · ${client}` : "AI agent"}
    </Badge>
  );
}

const policyStyles: Record<PolicyStatus, string> = {
  under_review: "border-line-strong bg-muted text-ink",
  proposed: "border-info-line bg-info-soft text-info",
  in_effect: "border-primary-line bg-primary-soft text-primary",
  needs_change: "border-support-line bg-support-soft text-support-ink",
  not_applicable: "border-line bg-muted text-muted-foreground",
};

export function PolicyStatusBadge({ status }: { status: PolicyStatus }) {
  return <Badge className={policyStyles[status]}>{POLICY_STATUS_LABELS[status]}</Badge>;
}
