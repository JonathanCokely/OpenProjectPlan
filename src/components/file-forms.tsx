"use client";

import { Check, CircleAlert, FileUp, LoaderCircle, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useRef, useState, useTransition } from "react";
import {
  FILE_ACCEPT,
  FILE_CATEGORIES,
  FILE_CATEGORY_LABELS,
  SUPPORTED_TYPES_SENTENCE,
  fileTypeForName,
  formatBytes,
  suggestCategory,
  titleFromFilename,
  type FileAccess,
  type FileCategory,
} from "@/lib/files";
import { cn } from "@/lib/utils";
import {
  cancelFileUploadAction,
  completeFileUploadAction,
  deleteFileAction,
  reviewFileAction,
  startFileUploadAction,
  updateFileAction,
} from "@/server/actions/file-actions";
import type { ActionResult } from "@/server/actions/result";
import { useT } from "./i18n-provider";
import { Button } from "./ui/button";
import { Field, FormMessage, Input, Select, Textarea } from "./ui/form";

type QueuedFile = {
  key: string;
  file: File;
  title: string;
  category: FileCategory;
  state: "ready" | "uploading" | "checking" | "shared" | "review" | "error";
  progress: number;
  error?: string;
};

/** Sends the bytes straight to storage with the signed link, reporting progress. */
function sendFile(
  upload: { url: string; method: string; headers: Record<string, string> },
  file: File,
  onProgress: (fraction: number) => void,
  t: (text: string, vars?: Record<string, string | number>) => string,
) {
  return new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open(upload.method, upload.url);
    for (const [name, value] of Object.entries(upload.headers)) request.setRequestHeader(name, value);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    request.onload = () =>
      request.status >= 200 && request.status < 300
        ? resolve()
        : reject(new Error(t("The upload was refused (error {status}). Please try again.", { status: request.status })));
    request.onerror = () => reject(new Error(t("The upload couldn't get through. Check your connection and try again.")));
    request.send(file);
  });
}

/**
 * Pick or drop files, name them, and upload. Files go straight from the
 * device to private storage; the app then checks each one before it appears.
 */
export function FileUploader({
  slug,
  maxBytes,
  reviewRequired,
  projectIsPrivate,
}: {
  slug: string;
  maxBytes: number;
  /** True for neighbors: their files wait for a maintainer. */
  reviewRequired: boolean;
  projectIsPrivate: boolean;
}) {
  const { t, tn } = useT();
  const id = useId();
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [queue, setQueue] = useState<QueuedFile[]>([]);
  const [access, setAccess] = useState<FileAccess>("public");
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const update = (key: string, patch: Partial<QueuedFile>) => setQueue((items) => items.map((item) => (item.key === key ? { ...item, ...patch } : item)));

  function addFiles(list: FileList | null) {
    if (!list) return;
    setNotice(null);
    const added: QueuedFile[] = Array.from(list).map((file) => {
      const type = fileTypeForName(file.name);
      const error = !type
        ? t("This type of file isn't supported.")
        : file.size === 0
          ? t("This file is empty.")
          : file.size > maxBytes
            ? t("Too big: files can be up to {size}.", { size: formatBytes(maxBytes) })
            : undefined;
      return {
        key: `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        title: titleFromFilename(file.name),
        category: suggestCategory(file.name),
        state: error ? "error" : "ready",
        progress: 0,
        error,
      };
    });
    setQueue((items) => [...items.filter((item) => item.state !== "shared" && item.state !== "review"), ...added]);
    if (inputRef.current) inputRef.current.value = "";
  }

  // On a slow connection someone can pick files before this component hydrates.
  // The browser keeps the selection on the input but React never sees the change
  // event, so pick up anything already chosen once we're interactive.
  useEffect(() => {
    const files = inputRef.current?.files;
    if (files?.length) addFiles(files);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once, on hydration
  }, []);

  async function uploadAll() {
    setBusy(true);
    setNotice(null);
    let shared = 0;
    let queued = 0;
    for (const item of queue.filter((entry) => entry.state === "ready")) {
      update(item.key, { state: "uploading", progress: 0, error: undefined });
      const started = await startFileUploadAction(slug, {
        filename: item.file.name,
        sizeBytes: item.file.size,
        title: item.title.trim() || undefined,
        category: item.category,
        access,
      });
      if (!started.ok || !started.data) {
        update(item.key, { state: "error", error: started.ok ? t("Something went wrong.") : started.error });
        continue;
      }
      try {
        await sendFile(started.data.upload, item.file, (fraction) => update(item.key, { progress: fraction }), t);
      } catch (error) {
        await cancelFileUploadAction(slug, started.data.fileId);
        update(item.key, { state: "error", error: error instanceof Error ? error.message : t("The upload failed.") });
        continue;
      }
      update(item.key, { state: "checking", progress: 1 });
      const done = await completeFileUploadAction(slug, started.data.fileId);
      if (!done.ok || !done.data) {
        update(item.key, { state: "error", error: done.ok ? t("Something went wrong.") : done.error });
        continue;
      }
      if (done.data.status === "active") shared += 1;
      else queued += 1;
      update(item.key, { state: done.data.status === "active" ? "shared" : "review" });
    }
    setBusy(false);
    if (shared || queued) {
      setNotice(
        [
          shared ? tn(shared, "{count} file is now on the project.", "{count} files are now on the project.") : "",
          queued ? tn(queued, "{count} file is waiting for a maintainer to review.", "{count} files are waiting for a maintainer to review.") : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
      router.refresh();
    }
  }

  const ready = queue.filter((item) => item.state === "ready").length;

  return (
    <div className="flex flex-col gap-4">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          addFiles(event.dataTransfer.files);
        }}
        className={cn(
          "flex flex-col items-center gap-3 rounded-xl border-2 border-dashed px-4 py-7 text-center transition-colors",
          dragging ? "border-primary bg-primary-soft" : "border-line-strong bg-paper",
        )}
      >
        <span className="flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary">
          <FileUp className="size-6" aria-hidden />
        </span>
        <div>
          <p className="font-bold">
            <span className="hidden sm:inline">{t("Drop files here, or")} </span>
            <label className="inline-flex min-h-11 cursor-pointer items-center rounded-md px-1 text-primary underline underline-offset-4 has-focus-visible:outline-3 has-focus-visible:outline-ink sm:min-h-0">
              <span className="sm:hidden">{t("Choose files or take a photo")}</span>
              <span className="hidden sm:inline">{t("choose files")}</span>
              <input
                ref={inputRef}
                type="file"
                multiple
                accept={FILE_ACCEPT}
                className="sr-only"
                onChange={(event) => addFiles(event.target.files)}
              />
            </label>
          </p>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
            {t("{types}, up to {size} each. Location data is removed from photos.", { types: t(SUPPORTED_TYPES_SENTENCE), size: formatBytes(maxBytes) })}
          </p>
        </div>
      </div>

      {queue.length > 0 ? (
        <ul className="flex flex-col gap-3" aria-label={t("Files to upload")}>
          {queue.map((item) => (
            <li key={item.key} className="rounded-xl border border-line bg-card p-3 sm:p-4">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 shrink-0">
                  {item.state === "shared" || item.state === "review" ? (
                    <Check className="size-5 text-primary" aria-hidden />
                  ) : item.state === "error" ? (
                    <CircleAlert className="size-5 text-danger" aria-hidden />
                  ) : item.state === "uploading" || item.state === "checking" ? (
                    <LoaderCircle className="size-5 animate-spin text-primary motion-reduce:animate-none" aria-hidden />
                  ) : (
                    <FileUp className="size-5 text-muted-foreground" aria-hidden />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm break-all text-muted-foreground">
                    {item.file.name} · {formatBytes(item.file.size)}
                  </p>
                  {item.state === "ready" ? (
                    <div className="mt-2 grid gap-3 sm:grid-cols-[1fr_220px]">
                      <Field label={t("Title")} htmlFor={`${id}-${item.key}-title`}>
                        <Input
                          id={`${id}-${item.key}-title`}
                          value={item.title}
                          maxLength={160}
                          onChange={(event) => update(item.key, { title: event.target.value })}
                        />
                      </Field>
                      <Field label={t("What is it?")} htmlFor={`${id}-${item.key}-category`}>
                        <Select
                          id={`${id}-${item.key}-category`}
                          value={item.category}
                          onChange={(event) => update(item.key, { category: event.target.value as FileCategory })}
                        >
                          {FILE_CATEGORIES.map((category) => (
                            <option key={category} value={category}>
                              {t(FILE_CATEGORY_LABELS[category])}
                            </option>
                          ))}
                        </Select>
                      </Field>
                    </div>
                  ) : (
                    <p className="mt-0.5 font-bold break-words">{item.title}</p>
                  )}
                  {item.state === "uploading" || item.state === "checking" ? (
                    <div className="mt-2">
                      <div
                        role="progressbar"
                        aria-label={t("Uploading {title}", { title: item.title })}
                        aria-valuenow={Math.round(item.progress * 100)}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        className="h-2 overflow-hidden rounded-full bg-muted"
                      >
                        <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${Math.round(item.progress * 100)}%` }} />
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground" aria-live="polite">
                        {item.state === "checking" ? t("Checking the file…") : t("Uploading… {percent}%", { percent: Math.round(item.progress * 100) })}
                      </p>
                    </div>
                  ) : null}
                  {item.state === "shared" ? <p className="mt-1 text-sm font-semibold text-primary">{t("Added to the project.")}</p> : null}
                  {item.state === "review" ? <p className="mt-1 text-sm font-semibold text-info">{t("Sent for review.")}</p> : null}
                  {item.state === "error" ? (
                    <p role="alert" className="mt-1 text-sm font-semibold text-danger">
                      {item.error}
                    </p>
                  ) : null}
                </div>
                {item.state === "ready" || item.state === "error" ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t("Remove {name}", { name: item.file.name })}
                    onClick={() => setQueue((items) => items.filter((entry) => entry.key !== item.key))}
                  >
                    <X />
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      {ready > 0 ? (
        <>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1.5 text-[0.95rem] font-bold">{ready === 1 ? t("Who can see it?") : t("Who can see them?")}</legend>
            {[
              {
                value: "public" as const,
                label: projectIsPrivate ? t("Everyone who can see the project") : t("Everyone"),
                hint: projectIsPrivate
                  ? t("While the project is private, that's only its members. If it goes public, so do these files.")
                  : t("Anyone who visits the project page."),
              },
              {
                value: "members" as const,
                label: t("Project members only"),
                hint: t("Stays private even when the project is public, like a lease draft or a budget with names."),
              },
            ].map((option) => (
              <label
                key={option.value}
                className="flex cursor-pointer gap-3 rounded-xl border border-control bg-card p-3.5 has-checked:border-primary has-checked:bg-primary-soft has-checked:ring-1 has-checked:ring-primary"
              >
                <input
                  type="radio"
                  name={`${id}-access`}
                  value={option.value}
                  checked={access === option.value}
                  onChange={() => setAccess(option.value)}
                  className="mt-1 size-5 shrink-0 accent-primary"
                />
                <span>
                  <span className="font-bold">{option.label}</span>
                  <span className="block text-sm text-muted-foreground">{option.hint}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
            <Button size="lg" onClick={uploadAll} disabled={busy} className="w-full sm:w-auto">
              <FileUp aria-hidden /> {busy ? t("Uploading…") : ready === 1 ? t("Upload file") : t("Upload {count} files", { count: ready })}
            </Button>
            {reviewRequired ? (
              <p className="text-sm text-muted-foreground">{t("A maintainer reviews files from neighbors before they're shared.")}</p>
            ) : null}
          </div>
        </>
      ) : null}

      {notice ? (
        <p role="status" className="rounded-lg border border-primary-line bg-primary-soft px-3 py-2.5 text-sm font-semibold text-primary">
          {notice}
        </p>
      ) : null}
    </div>
  );
}

/** Approve or decline a file someone suggested. */
export function ReviewFileButtons({ slug, fileId, title, compact = false }: { slug: string; fileId: string; title: string; compact?: boolean }) {
  const { t } = useT();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <div className={cn("flex gap-2", compact ? "flex-row" : "flex-col sm:flex-row")}>
        <Button
          size={compact ? "sm" : "md"}
          disabled={pending}
          onClick={() => startTransition(async () => setResult(await reviewFileAction(slug, fileId, "approve")))}
        >
          <Check aria-hidden /> {compact ? t("Share") : t("Share on the project")}
        </Button>
        <Button
          size={compact ? "sm" : "md"}
          variant="outline"
          disabled={pending}
          onClick={() => {
            if (!window.confirm(t("Decline “{title}”? It will be deleted.", { title }))) return;
            startTransition(async () => setResult(await reviewFileAction(slug, fileId, "decline")));
          }}
        >
          {t("Decline")}
        </Button>
      </div>
      {result && !result.ok ? <FormMessage result={result} /> : null}
    </div>
  );
}

type FileDetails = { title: string; description: string; category: FileCategory; access: FileAccess };

export function FileDetailsForm({ slug, fileId, values, isImage }: { slug: string; fileId: string; values: FileDetails; isImage: boolean }) {
  const { t } = useT();
  const [result, formAction, pending] = useActionState(updateFileAction.bind(null, slug, fileId), null);
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <Field label={t("Title")} htmlFor="file-title">
        <Input id="file-title" name="title" required maxLength={160} defaultValue={values.title} />
      </Field>
      <Field
        label={t("Description (optional)")}
        htmlFor="file-description"
        hint={isImage ? t("Say what it shows. Screen readers read this to people who can't see the image.") : t("Say what it is and where it came from.")}
      >
        <Textarea id="file-description" name="description" maxLength={2000} defaultValue={values.description} className="min-h-20" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("What is it?")} htmlFor="file-category">
          <Select id="file-category" name="category" defaultValue={values.category}>
            {FILE_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {t(FILE_CATEGORY_LABELS[category])}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("Who can see it?")} htmlFor="file-access">
          <Select id="file-access" name="access" defaultValue={values.access}>
            <option value="public">{t("Everyone who can see the project")}</option>
            <option value="members">{t("Project members only")}</option>
          </Select>
        </Field>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? t("Saving…") : t("Save details")}
        </Button>
        <FormMessage result={result} />
      </div>
    </form>
  );
}

export function DeleteFileButton({ slug, fileId, title, withdraw = false }: { slug: string; fileId: string; title: string; withdraw?: boolean }) {
  const { t } = useT();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  return (
    <div className="flex flex-col gap-2 sm:items-start">
      <Button
        variant="outline"
        disabled={pending}
        className="w-full border-danger-line text-danger hover:border-danger hover:bg-danger-soft sm:w-auto"
        onClick={() => {
          if (!window.confirm(withdraw ? t("Withdraw “{title}”? This can't be undone.", { title }) : t("Delete “{title}”? This can't be undone.", { title }))) return;
          startTransition(async () => {
            const outcome = await deleteFileAction(slug, fileId);
            setResult(outcome);
            if (outcome.ok) router.push(`/p/${slug}/files`);
          });
        }}
      >
        <Trash2 aria-hidden /> {pending ? t("Removing…") : withdraw ? t("Withdraw file") : t("Delete file")}
      </Button>
      {result && !result.ok ? <FormMessage result={result} /> : null}
    </div>
  );
}
