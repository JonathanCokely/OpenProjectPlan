import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

// Touch screens (pointer: coarse) get 44px targets; mouse users get slightly tighter controls.
export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg font-bold leading-none transition-colors active:translate-y-px disabled:pointer-events-none disabled:opacity-55 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-primary text-white hover:bg-primary-hover",
        secondary: "bg-muted text-ink hover:bg-line",
        outline: "border border-control bg-card text-ink hover:border-ink hover:bg-paper",
        ghost: "text-ink hover:bg-muted",
        support: "bg-support text-ink hover:bg-support-hover",
        danger: "bg-danger text-white hover:bg-danger-hover",
        link: "px-0 text-primary underline-offset-4 hover:underline active:translate-y-0",
        /** Solid white button for dark surfaces such as the app bar. */
        onDark: "bg-white text-primary hover:bg-primary-soft",
        /** Quiet button for dark surfaces. */
        onDarkGhost: "text-white hover:bg-white/12",
      },
      size: {
        sm: "h-9 px-3 text-sm pointer-coarse:h-10",
        md: "h-10 px-4 text-[0.95rem] pointer-coarse:h-11",
        lg: "h-12 px-5 text-base",
        icon: "size-10 pointer-coarse:size-11",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export type ButtonProps = ComponentProps<"button"> & VariantProps<typeof buttonVariants>;

export function Button({ className, variant, size, type = "button", ...props }: ButtonProps) {
  return <button type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

/** Use for links styled as buttons, so extra classes merge instead of fighting the variant's classes. */
export function buttonClass(options: VariantProps<typeof buttonVariants> & { className?: string } = {}) {
  const { className, ...variant } = options;
  return cn(buttonVariants(variant), className);
}
