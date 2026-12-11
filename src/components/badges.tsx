import { Bot, Building2, Languages, Lock, Shapes } from "lucide-react";
import type { ReactNode } from "react";
import {
  POLICY_STATUS_LABELS,
  PROPOSAL_STATUS_LABELS,
  type CategoryIconName,
  type PolicyStatus,
  type ProposalStatus,
  type StageTone,
} from "@/lib/constants";
import { cn } from "@/lib/utils";
import { getT } from "@/server/i18n";
import { CATEGORY_ICONS, STAGE_TONE_STYLES } from "./term-styles";

export { CATEGORY_ICONS, STAGE_TONE_STYLES };

export function Badge({ className, children, title }: { className?: string; children: ReactNode; title?: string }) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex h-6 items-center gap-1 rounded-md border px-2 pt-px text-[0.8rem] leading-none font-bold whitespace-nowrap [&_svg]:size-3.5",
        className,
      )}
    >
      {children}
    </span>
  );
}

type TermLike = { label: string; tone?: StageTone; icon?: CategoryIconName; status?: string };

export async function StageBadge({ stage }: { stage: TermLike }) {
  const { t } = await getT();
  return (
    <Badge className={STAGE_TONE_STYLES[stage.tone ?? "neutral"]} title={stage.status === "pending" ? t("Waiting for approval") : undefined}>
      {stage.label}
    </Badge>
  );
}

/** Category as a quiet icon and label; color is reserved for stage. */
export function CategoryBadge({ category, className }: { category: TermLike; className?: string }) {
  const Icon = CATEGORY_ICONS[category.icon ?? "shapes"] ?? Shapes;
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground", className)}>
      <Icon className="size-4" aria-hidden />
      {category.label}
    </span>
  );
}

export async function PrivateBadge() {
  const { t } = await getT();
  return (
    <Badge className="border-ink bg-ink text-white">
      <Lock aria-hidden /> {t("Private")}
    </Badge>
  );
}

/** Shown on projects an organization runs. */
export function OrganizationBadge({ name }: { name: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground">
      <Building2 className="size-4" aria-hidden />
      {name}
    </span>
  );
}

const proposalStyles: Record<ProposalStatus, string> = {
  open: "border-info-line bg-info-soft text-info",
  merged: "border-primary-line bg-primary-soft text-primary",
  rejected: "border-danger-line bg-danger-soft text-danger",
  withdrawn: "border-line bg-muted text-muted-foreground",
};

export async function ProposalStatusBadge({ status }: { status: ProposalStatus }) {
  const { t } = await getT();
  return <Badge className={proposalStyles[status]}>{t(PROPOSAL_STATUS_LABELS[status])}</Badge>;
}

/** Marks anything an AI agent wrote, so reviewers always know. */
export async function AgentBadge({ client }: { client?: string | null }) {
  const { t } = await getT();
  return (
    <Badge className="border-agent-line bg-agent-soft text-agent">
      <Bot aria-hidden /> {client ? t("AI agent · {client}", { client }) : t("AI agent")}
    </Badge>
  );
}

/** Marks text the AI translation agent wrote. Violet, like everything else AI-made. */
export async function TranslatedBadge() {
  const { t } = await getT();
  return (
    <Badge className="border-agent-line bg-agent-soft text-agent">
      <Languages aria-hidden /> {t("AI translation")}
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

export async function PolicyStatusBadge({ status }: { status: PolicyStatus }) {
  const { t } = await getT();
  return <Badge className={policyStyles[status]}>{t(POLICY_STATUS_LABELS[status])}</Badge>;
}
