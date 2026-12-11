"use client";

import { ArrowDown, ArrowUp, Plus, Trash2, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { newSectionId, type PlanSection } from "@/lib/sections";
import { cn } from "@/lib/utils";
import { useT } from "./i18n-provider";
import { MarkdownEditor } from "./markdown-editor";
import { Button } from "./ui/button";
import { Input } from "./ui/form";

/**
 * Edits a whole plan as an ordered list of sections. The result is submitted
 * as JSON in a hidden input named `name`, so it works inside any Server Action form.
 */
export function PlanEditor({
  initialSections,
  name = "sections",
  conflictIds = [],
}: {
  initialSections: PlanSection[];
  name?: string;
  conflictIds?: string[];
}) {
  const { t } = useT();
  const [sections, setSections] = useState<PlanSection[]>(initialSections);
  const conflicts = new Set(conflictIds);

  function update(id: string, patch: Partial<PlanSection>) {
    setSections((current) => current.map((section) => (section.id === id ? { ...section, ...patch } : section)));
  }

  function move(index: number, delta: number) {
    setSections((current) => {
      const target = index + delta;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  function remove(id: string) {
    const section = sections.find((s) => s.id === id);
    if (section?.body && !window.confirm(t("Remove the “{title}” section?", { title: section.title }))) return;
    setSections((current) => current.filter((s) => s.id !== id));
  }

  function addAfter(index: number) {
    setSections((current) => {
      const next = [...current];
      next.splice(index + 1, 0, { id: newSectionId(), title: t("New section"), body: "" });
      return next;
    });
  }

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <input type="hidden" name={name} value={JSON.stringify(sections)} />
      {sections.map((section, index) => {
        const inConflict = conflicts.has(section.id);
        // Rendered twice: beside the title on wide screens, under the editor on phones.
        const controls = (
          <>
            <Button variant="ghost" size="icon" aria-label={t("Move section up")} disabled={index === 0} onClick={() => move(index, -1)}>
              <ArrowUp />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("Move section down")}
              disabled={index === sections.length - 1}
              onClick={() => move(index, 1)}
            >
              <ArrowDown />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("Remove section")}
              disabled={sections.length === 1}
              onClick={() => remove(section.id)}
              className="hover:bg-danger-soft hover:text-danger"
            >
              <Trash2 />
            </Button>
          </>
        );
        return (
          <div
            key={section.id}
            className={cn("rounded-xl border bg-card p-3 sm:p-4", inConflict ? "border-support-hover bg-support-soft/50" : "border-line")}
          >
            {inConflict ? (
              <p className="mb-3 flex items-start gap-2 text-sm font-semibold text-support-ink">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                {t("Both the current plan and the proposal changed this section. Keep the right parts and delete the ⚠ marker lines.")}
              </p>
            ) : null}
            <div className="flex items-center gap-2">
              <span aria-hidden className="street-sign size-8 shrink-0 justify-center px-0 text-sm">
                {index + 1}
              </span>
              <Input
                value={section.title}
                onChange={(event) => update(section.id, { title: event.target.value })}
                aria-label={t("Section {number} title", { number: index + 1 })}
                className="font-bold"
                maxLength={160}
              />
              <div className="hidden shrink-0 items-center sm:flex">{controls}</div>
            </div>
            <div className="mt-3 sm:pl-10">
              <MarkdownEditor
                value={section.body}
                onChange={(body) => update(section.id, { body })}
                label={t("{title} content", { title: section.title })}
                highlight={inConflict}
              />
              <div className="mt-1 flex items-center justify-between gap-2">
                <Button variant="link" size="sm" className="px-1" onClick={() => addAfter(index)}>
                  <Plus /> {t("Add a section below")}
                </Button>
                <div className="flex items-center sm:hidden">{controls}</div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
