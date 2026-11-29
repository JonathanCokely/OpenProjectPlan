import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { siteConfig, type Greeting } from "@/lib/site";
import { cn } from "@/lib/utils";

/**
 * The signpost mark: two blades on one pole, pointing different ways to the same corner.
 * `tile` draws it on its sign-green square (favicons, light surfaces); without it, the
 * glyph sits directly on a dark surface such as the app bar.
 */
export function BrandMark({ className, tile = true }: { className?: string; tile?: boolean }) {
  return (
    <svg viewBox={tile ? "0 0 32 32" : "5 5 22 23"} className={cn("size-8 shrink-0", className)} aria-hidden focusable="false">
      {tile ? <rect width="32" height="32" rx="7" fill="#0a6b4e" /> : null}
      <rect x="14.75" y="6" width="2.5" height="21" rx="1.25" fill="#fff" />
      <path d="M7.5 7.5h14.25L25 11l-3.25 3.5H7.5a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1z" fill="#fff" />
      <path d="M24.5 16.5H10.25L7 20l3.25 3.5H24.5a1 1 0 0 0 1-1v-5a1 1 0 0 0-1-1z" fill="#ffc72c" />
    </svg>
  );
}

/** Mark plus product name, for dark surfaces. The name is marked translate="no" so page translation leaves it alone. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <Link href="/" className={cn("flex items-center gap-2 rounded-md text-lg font-extrabold tracking-tight", className)}>
      <BrandMark tile={false} className="size-7" />
      <span translate="no" className="pt-0.5">
        {siteConfig.name}
      </span>
    </Link>
  );
}

/** A street-name blade. `note` is the small text at the end, where a block number would go. */
export function StreetSign({
  children,
  note,
  className,
}: {
  children: ReactNode;
  note?: ReactNode;
  className?: string;
}) {
  return (
    <span className={cn("street-sign", className)}>
      <span className="pt-[0.1em]">{children}</span>
      {note ? <span className="street-sign-note pt-[0.15em]">{note}</span> : null}
    </span>
  );
}

// Small, fixed offsets so the blades look installed by hand without looking messy.
const tilts = ["-1.5deg", "1deg", "-0.5deg", "1.5deg", "-1deg", "0.5deg", "-1.5deg", "1deg"];
const shifts = ["-1.75rem", "1.5rem", "-1rem", "2rem", "-1.5rem", "0.75rem", "-2rem", "1.25rem"];

/**
 * The welcome signpost: "welcome" in the languages of the neighborhood,
 * each blade labeled with the language's own name.
 */
export function Signpost({ greetings, className }: { greetings: Greeting[]; className?: string }) {
  return (
    <ul className={cn("signpost", className)} aria-label="Welcome, in languages spoken in the neighborhood">
      {greetings.map((greeting, index) => (
        <li
          key={greeting.lang}
          lang={greeting.lang}
          dir={greeting.dir ?? "ltr"}
          className="street-sign"
          style={
            {
              "--blade-tilt": tilts[index % tilts.length],
              "--blade-shift": shifts[index % shifts.length],
              "--blade-index": index,
            } as CSSProperties
          }
        >
          <span className="pt-[0.1em]">{greeting.text}</span>
          <span className="street-sign-note pt-[0.15em]">{greeting.label}</span>
        </li>
      ))}
    </ul>
  );
}
