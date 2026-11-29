import { diffWords } from "diff";

/**
 * A plan is an ordered list of sections. Each section has a stable id so that
 * proposals, diffs, and merges can line sections up even after edits or moves.
 * Bodies are Markdown: easy to diff, easy for people and LLMs to read and write.
 */
export type PlanSection = { id: string; title: string; body: string };

const SECTION_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export function newSectionId(): string {
  return `s_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
}

function normalizeBody(body: string): string {
  return body.replace(/\r\n?/g, "\n").trim();
}

/** Trims text, fills in missing or duplicate ids, and drops nothing. */
export function normalizeSections(input: ReadonlyArray<Partial<PlanSection>>): PlanSection[] {
  const seen = new Set<string>();
  return input.map((section) => {
    let id = (section.id ?? "").trim();
    if (!SECTION_ID_PATTERN.test(id) || seen.has(id)) id = newSectionId();
    seen.add(id);
    return {
      id,
      title: (section.title ?? "").trim() || "Untitled section",
      body: normalizeBody(section.body ?? ""),
    };
  });
}

export function sameSection(a: PlanSection | undefined, b: PlanSection | undefined): boolean {
  if (!a || !b) return a === b;
  return a.title === b.title && a.body === b.body;
}

export function samePlan(a: readonly PlanSection[], b: readonly PlanSection[]): boolean {
  return a.length === b.length && a.every((section, i) => section.id === b[i].id && sameSection(section, b[i]));
}

// ---------------------------------------------------------------------------
// Diff
// ---------------------------------------------------------------------------

export type SectionChangeKind = "added" | "removed" | "modified" | "unchanged";

export interface SectionChange {
  id: string;
  kind: SectionChangeKind;
  before?: PlanSection;
  after?: PlanSection;
  titleChanged: boolean;
  bodyChanged: boolean;
  /** The section kept its content but changed position relative to the others. */
  moved: boolean;
}

/** Section-level changes from `base` to `next`, in reading order (removed sections stay where they were). */
export function diffSections(base: readonly PlanSection[], next: readonly PlanSection[]): SectionChange[] {
  const baseById = new Map(base.map((section) => [section.id, section]));
  const nextIds = new Set(next.map((section) => section.id));

  const commonBase = base.filter((s) => nextIds.has(s.id)).map((s) => s.id);
  const commonNext = next.filter((s) => baseById.has(s.id)).map((s) => s.id);
  const positionInBase = new Map(commonBase.map((id, i) => [id, i]));
  const positionInNext = new Map(commonNext.map((id, i) => [id, i]));

  // Removed sections are shown right after the closest surviving section that preceded them.
  const removedAfter = new Map<string | null, PlanSection[]>();
  let lastSurviving: string | null = null;
  for (const section of base) {
    if (nextIds.has(section.id)) {
      lastSurviving = section.id;
    } else {
      const bucket = removedAfter.get(lastSurviving) ?? [];
      bucket.push(section);
      removedAfter.set(lastSurviving, bucket);
    }
  }

  const removed = (section: PlanSection): SectionChange => ({
    id: section.id,
    kind: "removed",
    before: section,
    titleChanged: false,
    bodyChanged: false,
    moved: false,
  });

  const changes: SectionChange[] = (removedAfter.get(null) ?? []).map(removed);
  for (const section of next) {
    const before = baseById.get(section.id);
    if (!before) {
      changes.push({ id: section.id, kind: "added", after: section, titleChanged: false, bodyChanged: false, moved: false });
      continue;
    }
    const titleChanged = before.title !== section.title;
    const bodyChanged = before.body !== section.body;
    changes.push({
      id: section.id,
      kind: titleChanged || bodyChanged ? "modified" : "unchanged",
      before,
      after: section,
      titleChanged,
      bodyChanged,
      moved: positionInBase.get(section.id) !== positionInNext.get(section.id),
    });
    for (const gone of removedAfter.get(section.id) ?? []) changes.push(removed(gone));
  }
  return changes;
}

export function hasChanges(changes: readonly SectionChange[]): boolean {
  return changes.some((change) => change.kind !== "unchanged" || change.moved);
}

export function summarizeChanges(changes: readonly SectionChange[]) {
  return {
    added: changes.filter((c) => c.kind === "added").length,
    removed: changes.filter((c) => c.kind === "removed").length,
    modified: changes.filter((c) => c.kind === "modified").length,
    moved: changes.filter((c) => c.moved && c.kind === "unchanged").length,
  };
}

export type WordDiffPart = { value: string; added?: boolean; removed?: boolean };

/** Word-level diff for showing tracked changes inside one section. */
export function wordDiff(before: string, after: string): WordDiffPart[] {
  return diffWords(before, after).map((part) => ({
    value: part.value,
    ...(part.added ? { added: true } : {}),
    ...(part.removed ? { removed: true } : {}),
  }));
}

// ---------------------------------------------------------------------------
// Three-way merge
// ---------------------------------------------------------------------------

export type MergeConflictReason = "both_modified" | "modified_and_removed";

export interface MergeConflict {
  id: string;
  reason: MergeConflictReason;
  base?: PlanSection;
  current?: PlanSection;
  proposed?: PlanSection;
}

export interface MergeResult {
  sections: PlanSection[];
  conflicts: MergeConflict[];
  /** True when nothing changed on the current plan since the proposal started. */
  fastForward: boolean;
}

// Plain-text markers (no Markdown syntax) so they survive the rich-text editor intact.
export const CONFLICT_START = "⚠ Conflict: current plan version";
export const CONFLICT_SEPARATOR = "⚠ Conflict: proposed version";
export const CONFLICT_END = "⚠ End of conflict";

function conflictBody(current: string, proposed: string): string {
  return [CONFLICT_START, current, CONFLICT_SEPARATOR, proposed, CONFLICT_END].join("\n\n");
}

export function hasConflictMarkers(sections: readonly PlanSection[]): boolean {
  return sections.some((s) => s.body.includes("⚠ Conflict:") || s.body.includes(CONFLICT_END));
}

/**
 * Merge a proposal into a plan that may have moved on since the proposal was
 * written. `base` is the revision the proposal started from, `current` is the
 * plan today, and `proposed` is the proposal's version.
 *
 * Sections are merged independently (title and body separately), so a
 * proposal only conflicts when both sides changed the same part of the same
 * section. Conflicting sections keep both versions between conflict markers
 * so a reviewer can resolve them in the editor.
 */
export function mergeSections(
  base: readonly PlanSection[],
  current: readonly PlanSection[],
  proposed: readonly PlanSection[],
): MergeResult {
  if (samePlan(base, current)) {
    return { sections: proposed.map((s) => ({ ...s })), conflicts: [], fastForward: true };
  }

  const baseById = new Map(base.map((s) => [s.id, s]));
  const currentById = new Map(current.map((s) => [s.id, s]));
  const proposedById = new Map(proposed.map((s) => [s.id, s]));
  const conflicts: MergeConflict[] = [];
  const resolved = new Map<string, PlanSection | null>(); // null = removed

  const ids = new Set([...baseById.keys(), ...currentById.keys(), ...proposedById.keys()]);
  for (const id of ids) {
    const b = baseById.get(id);
    const c = currentById.get(id);
    const p = proposedById.get(id);

    if (b) {
      const currentChanged = !c || !sameSection(b, c);
      const proposedChanged = !p || !sameSection(b, p);
      if (!proposedChanged) {
        resolved.set(id, c ?? null);
      } else if (!currentChanged) {
        resolved.set(id, p ?? null);
      } else if (!c && !p) {
        resolved.set(id, null);
      } else if (!c || !p) {
        // One side removed the section while the other edited it: keep the edit, flag it.
        conflicts.push({ id, reason: "modified_and_removed", base: b, current: c, proposed: p });
        resolved.set(id, (c ?? p)!);
      } else if (sameSection(c, p)) {
        resolved.set(id, c);
      } else {
        const title =
          c.title === b.title ? p.title : p.title === b.title ? c.title : c.title === p.title ? c.title : null;
        const body = c.body === b.body ? p.body : p.body === b.body ? c.body : c.body === p.body ? c.body : null;
        if (title !== null && body !== null) {
          resolved.set(id, { id, title, body });
        } else {
          conflicts.push({ id, reason: "both_modified", base: b, current: c, proposed: p });
          resolved.set(id, {
            id,
            title: title ?? c.title,
            body: body ?? conflictBody(c.body, p.body),
          });
        }
      }
    } else if (c && p) {
      // Same new id on both sides (unlikely with random ids).
      if (sameSection(c, p)) resolved.set(id, c);
      else {
        conflicts.push({ id, reason: "both_modified", current: c, proposed: p });
        resolved.set(id, { id, title: c.title, body: conflictBody(c.body, p.body) });
      }
    } else {
      resolved.set(id, (c ?? p)!);
    }
  }

  // Order: the current plan's order, with sections new in the proposal inserted
  // after the section that precedes them in the proposal.
  const ordered: string[] = current.map((s) => s.id);
  proposed.forEach((section, index) => {
    if (ordered.includes(section.id)) return;
    let anchor: string | null = null;
    for (let i = index - 1; i >= 0; i--) {
      if (ordered.includes(proposed[i].id)) {
        anchor = proposed[i].id;
        break;
      }
    }
    const at = anchor === null ? 0 : ordered.indexOf(anchor) + 1;
    ordered.splice(at, 0, section.id);
  });
  for (const id of baseById.keys()) {
    if (!ordered.includes(id) && resolved.get(id)) ordered.push(id);
  }

  const sections = ordered
    .map((id) => resolved.get(id))
    .filter((section): section is PlanSection => Boolean(section));
  return { sections, conflicts, fastForward: false };
}

// ---------------------------------------------------------------------------
// Patches (how agents describe edits without resending the whole plan)
// ---------------------------------------------------------------------------

export type SectionPatch =
  | { action: "update"; sectionId: string; title?: string; body?: string }
  | { action: "add"; title: string; body: string; afterSectionId?: string }
  | { action: "remove"; sectionId: string };

export function applySectionPatches(plan: readonly PlanSection[], patches: readonly SectionPatch[]): PlanSection[] {
  const result = plan.map((s) => ({ ...s }));
  for (const patch of patches) {
    if (patch.action === "update") {
      const target = result.find((s) => s.id === patch.sectionId);
      if (!target) throw new Error(`No section with id "${patch.sectionId}"`);
      if (patch.title !== undefined) target.title = patch.title;
      if (patch.body !== undefined) target.body = patch.body;
    } else if (patch.action === "remove") {
      const index = result.findIndex((s) => s.id === patch.sectionId);
      if (index === -1) throw new Error(`No section with id "${patch.sectionId}"`);
      result.splice(index, 1);
    } else {
      const section = { id: newSectionId(), title: patch.title, body: patch.body };
      if (patch.afterSectionId) {
        const index = result.findIndex((s) => s.id === patch.afterSectionId);
        if (index === -1) throw new Error(`No section with id "${patch.afterSectionId}"`);
        result.splice(index + 1, 0, section);
      } else {
        result.push(section);
      }
    }
  }
  return normalizeSections(result);
}

/** The whole plan as one Markdown document (for agents, exports, and previews). */
export function planToMarkdown(title: string, sections: readonly PlanSection[]): string {
  return [`# ${title}`, ...sections.map((s) => `## ${s.title}\n\n${s.body}`.trim())].join("\n\n") + "\n";
}

export const PLAN_TEMPLATE: ReadonlyArray<{ title: string; body: string }> = [
  {
    title: "Summary",
    body: "_In two or three sentences: what is this project, where is it, and who benefits?_",
  },
  {
    title: "Community need",
    body: "_What problem or opportunity does this address? Share what neighbors have said, and any data that shows the need._",
  },
  {
    title: "Proposed solution",
    body: "_Describe what will be built, opened, or changed. What will it look like when it's done?_",
  },
  {
    title: "Location and site",
    body: "_Where will it happen? Note ownership, zoning, access, and anything about the site that matters._",
  },
  {
    title: "Budget and funding",
    body: "_Estimated costs (startup and ongoing) and where the money could come from: grants, donations, partners, revenue._",
  },
  {
    title: "Policy, permits, and approvals",
    body: "_Which laws, ordinances, permits, or public decisions affect this project? What needs to change?_",
  },
  {
    title: "Timeline",
    body: "_Key phases and target dates, from first steps to opening day._",
  },
  {
    title: "Team and partners",
    body: "_Who is leading this, and which organizations, businesses, or agencies are involved or needed?_",
  },
  {
    title: "How to help",
    body: "_What can neighbors do right now? Skills, time, funding, letters of support, or showing up to a meeting._",
  },
];
