import { describe, expect, it } from "vitest";
import {
  applySectionPatches,
  CONFLICT_START,
  diffSections,
  mergeSections,
  normalizeSections,
  planToMarkdown,
  summarizeChanges,
  wordDiff,
  type PlanSection,
} from "@/lib/sections";

const s = (id: string, title: string, body: string): PlanSection => ({ id, title, body });

const base = [
  s("a", "Summary", "A pocket park on a vacant lot."),
  s("b", "Budget", "About $40,000."),
  s("c", "Timeline", "Spring 2027."),
];

describe("normalizeSections", () => {
  it("fills missing and duplicate ids and trims text", () => {
    const result = normalizeSections([
      { id: "a", title: "  One ", body: " text \r\n" },
      { id: "a", title: "", body: "x" },
      { title: "Three", body: "y" },
    ]);
    expect(result[0]).toEqual({ id: "a", title: "One", body: "text" });
    expect(result[1].id).not.toBe("a");
    expect(result[1].title).toBe("Untitled section");
    expect(result[2].id).toMatch(/^s_/);
  });
});

describe("diffSections", () => {
  it("reports added, removed, modified, and moved sections in reading order", () => {
    const next = [s("c", "Timeline", "Spring 2027."), s("a", "Summary", "A pocket park and garden."), s("d", "Team", "Neighbors.")];
    const changes = diffSections(base, next);
    expect(changes.map((c) => [c.id, c.kind])).toEqual([
      ["c", "unchanged"],
      ["a", "modified"],
      ["b", "removed"],
      ["d", "added"],
    ]);
    expect(changes[0].moved).toBe(true);
    expect(summarizeChanges(changes)).toEqual({ added: 1, removed: 1, modified: 1, moved: 1 });
  });

  it("produces word-level diffs", () => {
    const parts = wordDiff("About $40,000.", "About $45,000 total.");
    expect(parts.some((p) => p.removed)).toBe(true);
    expect(parts.some((p) => p.added)).toBe(true);
  });
});

describe("mergeSections", () => {
  it("fast-forwards when the plan has not changed since the proposal started", () => {
    const proposed = [base[2], base[0]];
    const result = mergeSections(base, base, proposed);
    expect(result.fastForward).toBe(true);
    expect(result.conflicts).toEqual([]);
    expect(result.sections).toEqual(proposed);
  });

  it("merges edits to different sections", () => {
    const current = [base[0], s("b", "Budget", "About $40,000, with a $10,000 city match."), base[2]];
    const proposed = [s("a", "Summary", "A pocket park with a community garden."), base[1], base[2]];
    const result = mergeSections(base, current, proposed);
    expect(result.conflicts).toEqual([]);
    expect(result.sections.map((x) => x.body)).toEqual([
      "A pocket park with a community garden.",
      "About $40,000, with a $10,000 city match.",
      "Spring 2027.",
    ]);
  });

  it("merges a title edit on one side with a body edit on the other", () => {
    const current = [s("a", "Project summary", base[0].body), base[1], base[2]];
    const proposed = [s("a", "Summary", "A pocket park with benches."), base[1], base[2]];
    const result = mergeSections(base, current, proposed);
    expect(result.conflicts).toEqual([]);
    expect(result.sections[0]).toEqual(s("a", "Project summary", "A pocket park with benches."));
  });

  it("flags both sides editing the same section, keeping both versions between markers", () => {
    const current = [base[0], s("b", "Budget", "About $50,000."), base[2]];
    const proposed = [base[0], s("b", "Budget", "About $35,000."), base[2]];
    const result = mergeSections(base, current, proposed);
    expect(result.conflicts).toHaveLength(1);
    expect(result.conflicts[0]).toMatchObject({ id: "b", reason: "both_modified" });
    expect(result.sections[1].body).toContain(CONFLICT_START);
    expect(result.sections[1].body).toContain("About $50,000.");
    expect(result.sections[1].body).toContain("About $35,000.");
  });

  it("flags a section edited on one side and removed on the other", () => {
    const current = [base[0], s("b", "Budget", "Revised."), base[2]];
    const proposed = [base[0], base[2]];
    const result = mergeSections(base, current, proposed);
    expect(result.conflicts).toMatchObject([{ id: "b", reason: "modified_and_removed" }]);
    expect(result.sections.map((x) => x.id)).toEqual(["a", "b", "c"]);
  });

  it("applies removals and places new sections after their neighbor from the proposal", () => {
    const current = [base[0], base[1], base[2], s("e", "Partners", "The library.")];
    const proposed = [base[0], s("n", "Site", "Corner lot."), base[2]];
    const result = mergeSections(base, current, proposed);
    expect(result.conflicts).toEqual([]);
    expect(result.sections.map((x) => x.id)).toEqual(["a", "n", "c", "e"]);
  });

  it("treats identical edits on both sides as agreement", () => {
    const edited = s("b", "Budget", "About $42,000.");
    const result = mergeSections(base, [base[0], edited, base[2]], [base[0], edited, base[2]]);
    expect(result.conflicts).toEqual([]);
  });
});

describe("applySectionPatches", () => {
  it("updates, adds after a section, and removes", () => {
    const result = applySectionPatches(base, [
      { action: "update", sectionId: "a", body: "Updated summary." },
      { action: "add", title: "Risks", body: "Soil testing.", afterSectionId: "b" },
      { action: "remove", sectionId: "c" },
    ]);
    expect(result.map((x) => x.title)).toEqual(["Summary", "Budget", "Risks"]);
    expect(result[0].body).toBe("Updated summary.");
  });

  it("rejects unknown section ids", () => {
    expect(() => applySectionPatches(base, [{ action: "remove", sectionId: "zzz" }])).toThrow(/No section/);
  });
});

describe("planToMarkdown", () => {
  it("renders the plan as one document", () => {
    expect(planToMarkdown("Park", base)).toContain("## Budget\n\nAbout $40,000.");
  });
});
