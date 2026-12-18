import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

const badgeVariants = cva(
  "inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[0.6875rem] font-medium whitespace-nowrap",
  {
    variants: {
      variant: {
        neutral: "border-hairline-strong bg-white/[0.04] text-fg-muted",
        accent: "border-violet/35 bg-violet/15 text-violet-soft",
        solid: "border-transparent bg-fg text-void",
        success: "border-success/30 bg-success/10 text-success",
        danger: "border-danger/30 bg-danger/10 text-danger",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  },
);

export function Badge({
  className,
  variant,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

/** Maps booking / voucher / registration statuses to a badge tone. */
export function statusVariant(
  status: string,
): VariantProps<typeof badgeVariants>["variant"] {
  if (["Confirmed", "Approved", "Open", "Live", "Registration open"].includes(status)) {
    return "accent";
  }
  if (["Checked-in", "Completed", "Qualified", "Booked"].includes(status)) {
    return "success";
  }
  if (["Cancelled", "Rejected", "Expired", "NoShow", "Withdrawn"].includes(status)) {
    return "danger";
  }
  return "neutral";
}
