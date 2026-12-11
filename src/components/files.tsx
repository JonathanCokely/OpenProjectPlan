/* eslint-disable @next/next/no-img-element -- file previews come from /files/<id>, which redirects to signed storage links; next/image can't optimize those */
import { Clock, Download, FileImage, FileJson, FileSpreadsheet, FileText, Lock, Presentation, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { formatBytes, type FileKind } from "@/lib/files";
import type { Translator } from "@/lib/i18n/translator";
import { cn } from "@/lib/utils";
import type { FileView } from "@/server/domain";
import { getT } from "@/server/i18n";
import { AgentBadge, Badge } from "./badges";

const KIND_ICONS: Record<FileKind, LucideIcon> = {
  image: FileImage,
  pdf: FileText,
  document: FileText,
  spreadsheet: FileSpreadsheet,
  presentation: Presentation,
  text: FileText,
  data: FileJson,
};

export function FileKindIcon({ kind, className }: { kind: FileKind; className?: string }) {
  const Icon = KIND_ICONS[kind];
  return <Icon className={cn("size-5 shrink-0", className)} aria-hidden />;
}

export async function MembersOnlyBadge() {
  const { t } = await getT();
  return (
    <Badge className="border-ink/20 bg-muted text-ink">
      <Lock aria-hidden /> {t("Members only")}
    </Badge>
  );
}

export async function WaitingForReviewBadge() {
  const { t } = await getT();
  return (
    <Badge className="border-info-line bg-info-soft text-info">
      <Clock aria-hidden /> {t("Waiting for review")}
    </Badge>
  );
}

export function FileBadges({ file, className }: { file: FileView; className?: string }) {
  const badges = [
    file.status === "pending" ? <WaitingForReviewBadge key="pending" /> : null,
    file.access === "members" ? <MembersOnlyBadge key="members" /> : null,
    file.origin === "agent" ? <AgentBadge key="agent" client={file.agentClient} /> : null,
  ].filter(Boolean);
  if (badges.length === 0) return null;
  return <div className={cn("flex flex-wrap items-center gap-1.5", className)}>{badges}</div>;
}

export function fileMeta(file: FileView, { t, tn }: Pick<Translator, "t" | "tn">): string {
  const parts = [t(file.typeLabel), formatBytes(file.sizeBytes)];
  if (file.pageCount) parts.push(tn(file.pageCount, "{count} page", "{count} pages"));
  if (file.width && file.height) parts.push(`${file.width} × ${file.height}`);
  return parts.join(" · ");
}

/** Image thumbnails in a grid; each opens the image's page. */
export async function ImageGrid({ files, className }: { files: FileView[]; className?: string }) {
  const { t } = await getT();
  return (
    <ul className={cn("grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4", className)}>
      {files.map((file) => (
        <li key={file.id}>
          <Link
            href={file.pageUrl}
            className="group block overflow-hidden rounded-xl border border-line bg-card hover:border-primary focus-visible:outline-offset-2"
          >
            <span className="block aspect-[4/3] overflow-hidden bg-muted">
              {file.thumbnailUrl ? (
                <img
                  src={file.thumbnailUrl}
                  alt={file.description || file.title}
                  loading="lazy"
                  decoding="async"
                  className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none"
                />
              ) : null}
            </span>
            <span className="flex flex-col gap-1 px-3 pt-2.5 pb-3">
              <span className="line-clamp-2 text-[0.95rem] leading-snug font-bold">{file.title}</span>
              <span className="text-sm text-muted-foreground">{t(file.categoryLabel)}</span>
              <FileBadges file={file} className="mt-0.5" />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Documents as rows: what it is, who added it, and a direct download. */
export async function DocumentList({ files, compact = false }: { files: FileView[]; compact?: boolean }) {
  const translator = await getT();
  const { t, date } = translator;
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
      {files.map((file) => (
        <li key={file.id} className="flex items-center gap-1 pr-2">
          <Link href={file.pageUrl} className="flex min-w-0 flex-1 items-start gap-3 px-4 py-3.5 hover:bg-paper focus-visible:-outline-offset-4">
            <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
              <FileKindIcon kind={file.kind} />
            </span>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-[1rem] leading-snug font-bold break-words">{file.title}</span>
              <span className="text-sm text-muted-foreground">
                {compact ? t(file.categoryLabel) : `${t(file.categoryLabel)} · ${fileMeta(file, translator)}`}
              </span>
              {compact ? null : (
                <span className="text-sm text-muted-foreground">
                  {t("Added by {name} on {date}", { name: file.uploaderName?.trim() || t("Someone"), date: date(file.createdAt) })}
                </span>
              )}
              <FileBadges file={file} className="mt-1" />
            </span>
          </Link>
          <a
            href={`${file.url}?download=1`}
            className="flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-ink"
            aria-label={t("Download {title}", { title: file.title })}
            title={t("Download")}
          >
            <Download className="size-5" aria-hidden />
          </a>
        </li>
      ))}
    </ul>
  );
}

/** The overview page's picture of the project: the lead image large, a few more beside it. */
export async function OverviewGallery({ images, total, slug }: { images: FileView[]; total: number; slug: string }) {
  if (images.length === 0) return null;
  const { t } = await getT();
  const [lead, ...rest] = images;
  const others = rest.slice(0, 4);
  return (
    <section aria-labelledby="gallery-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="gallery-heading" className="text-2xl font-extrabold tracking-tight sm:text-[1.75rem]">
          {t("Renderings and photos")}
        </h2>
        <Link href={`/p/${slug}/files`} className="flex min-h-10 items-center text-sm font-bold text-primary hover:underline">
          {total > images.length ? t("See all {count}", { count: total }) : t("All files")}
        </Link>
      </div>
      <div className={cn("mt-4 grid gap-3", others.length > 0 && "sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]")}>
        <Link href={lead.pageUrl} className="group relative block overflow-hidden rounded-xl border border-line bg-muted">
          <img
            src={lead.previewUrl ?? lead.url}
            alt={lead.description || lead.title}
            className="aspect-[16/10] w-full object-cover transition-transform duration-300 group-hover:scale-[1.02] motion-reduce:transition-none"
          />
          <span className="absolute inset-x-0 bottom-0 bg-linear-to-t from-ink/85 to-transparent px-4 pt-10 pb-3 text-[0.95rem] font-bold text-white">
            {lead.title}
          </span>
        </Link>
        {others.length > 0 ? (
          // Beside the lead image on wide screens: one extra image fills the column,
          // two stack, three or four make a grid. Images are absolutely positioned so
          // the lead image alone sets the height.
          <ul
            className={cn(
              "grid gap-3",
              others.length === 1 ? "grid-cols-1" : others.length === 2 ? "grid-cols-2 sm:grid-cols-1 sm:grid-rows-2" : "grid-cols-2 sm:grid-rows-2",
            )}
          >
            {others.map((file) => (
              <li key={file.id}>
                <Link
                  href={file.pageUrl}
                  className={cn(
                    "group relative block overflow-hidden rounded-xl border border-line bg-muted sm:aspect-auto sm:h-full",
                    others.length === 1 ? "aspect-[16/10]" : "aspect-[4/3]",
                  )}
                  title={file.title}
                >
                  <img
                    src={(others.length === 1 ? file.previewUrl : file.thumbnailUrl) ?? file.url}
                    alt={file.description || file.title}
                    loading="lazy"
                    className="absolute inset-0 size-full object-cover transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none"
                  />
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
}
