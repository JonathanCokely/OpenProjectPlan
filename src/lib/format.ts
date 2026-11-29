const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

export function formatCents(cents: number | null | undefined): string {
  return currencyFormatter.format(Math.round((cents ?? 0) / 100));
}

export function formatCompactCents(cents: number | null | undefined): string {
  const dollars = Math.round((cents ?? 0) / 100);
  if (dollars < 10_000) return currencyFormatter.format(dollars);
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(dollars);
}

const dateFormatter = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });

export function formatDate(value: Date | string | null | undefined): string {
  if (!value) return "";
  const date = typeof value === "string" ? new Date(value.length === 10 ? `${value}T12:00:00` : value) : value;
  return dateFormatter.format(date);
}

export function displayName(name: string | null | undefined, isGuest?: boolean | null): string {
  if (isGuest) return "Guest";
  return name?.trim() || "Someone";
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count.toLocaleString("en-US")} ${count === 1 ? singular : plural}`;
}

export function percent(part: number, whole: number | null | undefined): number {
  if (!whole || whole <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((part / whole) * 100)));
}
