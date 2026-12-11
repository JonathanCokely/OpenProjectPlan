"use client";

import { Markdown } from "@tiptap/markdown";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Bold, Heading3, Italic, Link2, List, ListOrdered, Quote, Redo2, Undo2 } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useT } from "./i18n-provider";

function ToolbarButton({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn(
        "flex size-9 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-ink disabled:opacity-40 pointer-coarse:size-10 [&_svg]:size-[1.05rem]",
        active && "bg-primary-soft text-primary hover:bg-primary-soft hover:text-primary",
      )}
    >
      {children}
    </button>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  const { t } = useT();
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      heading: e.isActive("heading", { level: 3 }),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      quote: e.isActive("blockquote"),
      link: e.isActive("link"),
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  });

  function toggleLink() {
    if (state.link) {
      editor.chain().focus().unsetLink().run();
      return;
    }
    const url = window.prompt(t("Link address (https://…)"));
    if (!url) return;
    const href = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
  }

  return (
    <div
      className="chip-scroller items-center gap-0.5 border-b border-line bg-paper/60 py-1 pr-8 pl-1 [scroll-snap-type:none] sm:flex-wrap sm:px-1 sm:[mask-image:none]"
      role="toolbar"
      aria-label={t("Formatting")}
    >
      <ToolbarButton label={t("Bold")} active={state.bold} onClick={() => editor.chain().focus().toggleBold().run()}>
        <Bold />
      </ToolbarButton>
      <ToolbarButton label={t("Italic")} active={state.italic} onClick={() => editor.chain().focus().toggleItalic().run()}>
        <Italic />
      </ToolbarButton>
      <ToolbarButton label={t("Subheading")} active={state.heading} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}>
        <Heading3 />
      </ToolbarButton>
      <ToolbarButton label={t("Bulleted list")} active={state.bullet} onClick={() => editor.chain().focus().toggleBulletList().run()}>
        <List />
      </ToolbarButton>
      <ToolbarButton label={t("Numbered list")} active={state.ordered} onClick={() => editor.chain().focus().toggleOrderedList().run()}>
        <ListOrdered />
      </ToolbarButton>
      <ToolbarButton label={t("Quote")} active={state.quote} onClick={() => editor.chain().focus().toggleBlockquote().run()}>
        <Quote />
      </ToolbarButton>
      <ToolbarButton label={state.link ? t("Remove link") : t("Add link")} active={state.link} onClick={toggleLink}>
        <Link2 />
      </ToolbarButton>
      <span className="mx-1 h-5 w-px shrink-0 bg-line-strong" aria-hidden />
      <ToolbarButton label={t("Undo")} disabled={!state.canUndo} onClick={() => editor.chain().focus().undo().run()}>
        <Undo2 />
      </ToolbarButton>
      <ToolbarButton label={t("Redo")} disabled={!state.canRedo} onClick={() => editor.chain().focus().redo().run()}>
        <Redo2 />
      </ToolbarButton>
    </div>
  );
}

/**
 * A friendly rich-text editor that reads and writes Markdown, so plans stay
 * easy to diff, merge, export, and hand to AI agents.
 */
export function MarkdownEditor({
  value,
  onChange,
  label,
  highlight,
}: {
  value: string;
  onChange: (markdown: string) => void;
  label: string;
  highlight?: boolean;
}) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [3, 4] },
        link: { openOnClick: false, autolink: true, defaultProtocol: "https" },
      }),
      Markdown,
    ],
    content: value,
    contentType: "markdown",
    immediatelyRender: false,
    editorProps: {
      attributes: { class: "tiptap prose-plan", "aria-label": label, role: "textbox", "aria-multiline": "true" },
    },
    onUpdate: ({ editor: current }) => onChange(current.getMarkdown()),
  });

  return (
    <div
      className={cn(
        "overflow-hidden rounded-lg border bg-card focus-within:border-primary focus-within:ring-3 focus-within:ring-primary/25",
        highlight ? "border-support-hover" : "border-control",
      )}
    >
      {editor ? <Toolbar editor={editor} /> : <div className="h-11 border-b border-line bg-paper/60" />}
      <EditorContent editor={editor} />
    </div>
  );
}
