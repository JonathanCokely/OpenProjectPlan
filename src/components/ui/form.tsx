import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

// 16px text keeps phones from zooming in on focus; 44px height is a comfortable tap target.
const control =
  "w-full rounded-lg border border-control bg-card px-3 text-base text-ink placeholder:text-muted-foreground/80 hover:border-ink/60 focus:border-primary focus:outline-none focus:ring-3 focus:ring-primary/25 disabled:opacity-60";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(control, "h-11", className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn(control, "min-h-28 py-2.5 leading-relaxed", className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select className={cn(control, "h-11 pr-8", className)} {...props} />;
}

export function Label({ className, ...props }: ComponentProps<"label">) {
  return <label className={cn("text-[0.95rem] font-bold text-ink", className)} {...props} />;
}

export function Field({
  label,
  htmlFor,
  hint,
  error,
  children,
  className,
  labelClassName,
}: {
  label: string;
  htmlFor: string;
  hint?: ReactNode;
  error?: string;
  children: ReactNode;
  className?: string;
  labelClassName?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={htmlFor} className={labelClassName}>
        {label}
      </Label>
      {children}
      {hint && !error ? <p className="text-sm text-muted-foreground">{hint}</p> : null}
      {error ? <p className="text-sm font-semibold text-danger">{error}</p> : null}
    </div>
  );
}

export function FormMessage({ result }: { result: { ok: boolean; error?: string; message?: string } | null }) {
  if (!result) return null;
  if (!result.ok && result.error) {
    return (
      <p role="alert" className="rounded-lg border border-danger-line bg-danger-soft px-3 py-2.5 text-sm font-semibold text-danger">
        {result.error}
      </p>
    );
  }
  if (result.ok && result.message) {
    return (
      <p role="status" className="rounded-lg border border-primary-line bg-primary-soft px-3 py-2.5 text-sm font-semibold text-primary">
        {result.message}
      </p>
    );
  }
  return null;
}
