/* eslint-disable @next/next/no-img-element -- previews come from /files/<id>, which redirects to signed storage links */
import { Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { DeleteFileButton, FileUploader, ReviewFileButtons } from "@/components/file-forms";
import { DocumentList, FileBadges, FileKindIcon, ImageGrid, fileMeta } from "@/components/files";
import { SignInPrompt } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { EmptyState, Progress, Skeleton } from "@/components/ui/card";
import { Input } from "@/components/ui/form";
import { FILE_CATEGORIES, FILE_CATEGORY_LABELS, formatBytes, type FileCategory } from "@/lib/files";
import { displayName, formatDate, percent } from "@/lib/format";
import { cn } from "@/lib/utils";
import { listProjectFiles, type FileView } from "@/server/domain";
import { getCtx, loadOrNotFound } from "@/server/session";

export const metadata: Metadata = { title: "Files" };

export default function FilesPage({ params, searchParams }: PageProps<"/p/[slug]/files">) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Files params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Files({ params, searchParams }: Pick<PageProps<"/p/[slug]/files">, "params" | "searchParams">) {
  const { slug } = await params;
  const query = await searchParams;
  const category =
    typeof query.category === "string" && (FILE_CATEGORIES as readonly string[]).includes(query.category) ? (query.category as FileCategory) : undefined;
  const search = typeof query.q === "string" ? query.q.trim().slice(0, 100) : "";

  const ctx = await getCtx();
  const data = await loadOrNotFound(listProjectFiles(ctx, slug), `/p/${slug}/files`);
  const searched = search ? (await listProjectFiles(ctx, slug, { query: search })).files : data.files;
  const shown = category ? searched.filter((file) => file.category === category) : searched;
  const images = shown.filter((file) => file.kind === "image");
  const documents = shown.filter((file) => file.kind !== "image");
  const counts = new Map<FileCategory, number>();
  for (const file of data.files) counts.set(file.category, (counts.get(file.category) ?? 0) + 1);
  const { permissions, project, usage } = data;
  const signedIn = Boolean(ctx.actor && !ctx.actor.isGuest);

  const filterHref = (next: FileCategory | undefined) => {
    const params = new URLSearchParams();
    if (next) params.set("category", next);
    if (search) params.set("q", search);
    const qs = params.toString();
    return `/p/${slug}/files${qs ? `?${qs}` : ""}`;
  };

  return (
    <div className="flex flex-col gap-12">
      <section aria-labelledby="files-title">
        <h2 id="files-title" className="text-2xl font-extrabold tracking-tight sm:text-[1.75rem]">
          Documents and images
        </h2>
        <p className="mt-1 max-w-2xl text-muted-foreground">
          Renderings, site photos, budgets, letters of support, studies, and anything else that helps neighbors and officials understand the plan.
        </p>
        <div className="mt-5">
          {!signedIn ? (
            <SignInPrompt next={`/p/${slug}/files`}>Create a free account to add documents and photos to this project.</SignInPrompt>
          ) : !permissions.canUploadFiles ? null : !data.uploadsEnabled ? (
            <EmptyState title="File uploads aren't set up on this site yet.">The site&apos;s administrator needs to connect file storage.</EmptyState>
          ) : (
            <div className="rounded-xl border border-primary-line bg-primary-soft/50 p-4 sm:p-5">
              <h3 className="mb-4 text-lg font-extrabold">{permissions.canPublishFiles ? "Add files" : "Suggest a file"}</h3>
              <FileUploader
                slug={slug}
                maxBytes={usage.maxFileBytes}
                reviewRequired={!permissions.canPublishFiles}
                projectIsPrivate={project.visibility === "private"}
              />
            </div>
          )}
        </div>
      </section>

      {data.pending.length > 0 ? (
        <section aria-labelledby="pending-title">
          <h2 id="pending-title" className="text-xl font-extrabold sm:text-2xl">
            Waiting for review
          </h2>
          <p className="mt-1 text-muted-foreground">
            {permissions.canPublishFiles
              ? "Neighbors and AI agents suggested these. Open one to look closely, then share it or decline it."
              : "A maintainer will look at these soon. Only you and the project's maintainers can see them."}
          </p>
          <ul className="mt-4 flex flex-col gap-3">
            {data.pending.map((file) => (
              <PendingFile key={file.id} file={file} slug={slug} canReview={permissions.canPublishFiles} isMine={ctx.actor?.userId === file.uploaderId} />
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="library-title">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <h2 id="library-title" className="text-xl font-extrabold sm:text-2xl">
            On this project
          </h2>
          <form action={`/p/${slug}/files`} role="search" className="flex w-full gap-2 sm:w-96">
            {category ? <input type="hidden" name="category" value={category} /> : null}
            <Input name="q" defaultValue={search} placeholder="Search titles and text in files" aria-label="Search files" className="min-w-0" />
            <Button type="submit" variant="outline" size="icon" aria-label="Search">
              <Search />
            </Button>
          </form>
        </div>

        {data.files.length > 0 ? (
          <nav aria-label="File types" className="-mx-4 mt-4 sm:mx-0">
            <ul className="chip-scroller py-1 pr-10 pl-4 sm:flex-wrap sm:overflow-visible sm:px-0 sm:[mask-image:none]">
              <li>
                <FilterChip href={filterHref(undefined)} active={!category}>
                  All <span className={category ? "text-muted-foreground" : "text-white/80"}>{data.files.length}</span>
                </FilterChip>
              </li>
              {FILE_CATEGORIES.filter((name) => counts.has(name)).map((name) => (
                <li key={name}>
                  <FilterChip href={filterHref(name)} active={category === name}>
                    {FILE_CATEGORY_LABELS[name]} <span className={category === name ? "text-white/80" : "text-muted-foreground"}>{counts.get(name)}</span>
                  </FilterChip>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}

        <div className="mt-5 flex flex-col gap-6">
          {shown.length === 0 ? (
            <EmptyState title={search || category ? "No files match." : "No files yet."}>
              {search || category ? (
                <Link href={`/p/${slug}/files`} className="font-bold text-primary underline-offset-4 hover:underline">
                  Show all files
                </Link>
              ) : permissions.canUploadFiles ? (
                "Start with a photo of the site or a rendering of the idea. They appear on the project's overview page."
              ) : (
                "The project team hasn't added any documents or images yet."
              )}
            </EmptyState>
          ) : null}
          {search && shown.length > 0 ? (
            <p className="text-sm text-muted-foreground" role="status">
              {shown.length === 1 ? "1 file mentions" : `${shown.length} files mention`} “{search}”.
            </p>
          ) : null}
          {images.length > 0 ? <ImageGrid files={images} /> : null}
          {documents.length > 0 ? <DocumentList files={documents} /> : null}
        </div>
      </section>

      {permissions.canPublishFiles ? (
        <section aria-label="Storage" className="max-w-md">
          <p className="text-sm font-semibold text-muted-foreground">
            {formatBytes(usage.usedBytes)} of {formatBytes(usage.quotaBytes)} used
            {usage.waitingBytes > 0 ? `, plus ${formatBytes(usage.waitingBytes)} waiting for review` : ""}
          </p>
          <Progress className="mt-2" value={percent(usage.usedBytes, usage.quotaBytes)} label="File storage used" />
        </section>
      ) : null}
    </div>
  );
}

function FilterChip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={cn(
        "flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 pt-0.5 text-[0.95rem] font-semibold whitespace-nowrap",
        active ? "border-ink bg-ink text-white" : "border-line-strong bg-card hover:border-primary hover:text-primary",
      )}
    >
      {children}
    </Link>
  );
}

function PendingFile({ file, slug, canReview, isMine }: { file: FileView; slug: string; canReview: boolean; isMine: boolean }) {
  return (
    <li className="flex flex-col gap-3 rounded-xl border border-info-line bg-card p-4 sm:flex-row sm:items-center sm:gap-4">
      <Link href={file.pageUrl} className="flex min-w-0 flex-1 items-start gap-3 hover:text-primary">
        {file.thumbnailUrl ? (
          <img src={file.thumbnailUrl} alt="" className="size-16 shrink-0 rounded-lg border border-line object-cover" />
        ) : (
          <span className="flex size-16 shrink-0 items-center justify-center rounded-lg bg-info-soft text-info">
            <FileKindIcon kind={file.kind} className="size-6" />
          </span>
        )}
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="font-bold break-words">{file.title}</span>
          <span className="text-sm text-muted-foreground">
            {file.categoryLabel} · {fileMeta(file)}
          </span>
          <span className="text-sm text-muted-foreground">
            From {displayName(file.uploaderName)} on {formatDate(file.createdAt)}
          </span>
          <FileBadges file={file} className="mt-1" />
        </span>
      </Link>
      <div className="shrink-0">
        {canReview ? (
          <ReviewFileButtons slug={slug} fileId={file.id} title={file.title} compact />
        ) : isMine ? (
          <DeleteFileButton slug={slug} fileId={file.id} title={file.title} label="Withdraw" />
        ) : null}
      </div>
    </li>
  );
}
