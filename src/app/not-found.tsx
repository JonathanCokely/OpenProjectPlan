import Link from "next/link";
import { StreetSign } from "@/components/brand";
import { buttonClass } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-4 py-16 text-center sm:py-24">
      <StreetSign className="text-xl" note="Page not found">
        Dead End
      </StreetSign>
      <h1 className="mt-6 text-[2rem] leading-tight font-extrabold tracking-tight text-balance sm:text-4xl">We couldn&apos;t find that page</h1>
      <p className="mt-3 text-lg text-muted-foreground">
        The project may be private, or the link may be wrong. If it&apos;s private, sign in with an account that has access.
      </p>
      <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
        <Link href="/#projects" className={buttonClass({ size: "lg" })}>
          Browse projects
        </Link>
        <Link href="/sign-in" className={buttonClass({ variant: "outline", size: "lg" })}>
          Sign in
        </Link>
      </div>
    </div>
  );
}
