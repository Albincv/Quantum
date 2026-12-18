import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

const buttonVariants = cva(
  [
    "group/button inline-flex shrink-0 items-center justify-center gap-2 rounded-full font-medium whitespace-nowrap select-none",
    "transition-[background-color,color,border-color,box-shadow,transform,opacity] duration-200 ease-out-expo",
    "outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-canvas",
    "active:translate-y-px disabled:pointer-events-none disabled:opacity-40",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  ].join(" "),
  {
    variants: {
      variant: {
        primary:
          "bg-fg text-void shadow-[0_10px_30px_-12px_rgb(var(--violet-rgb)/0.7)] hover:bg-white hover:shadow-[0_14px_40px_-12px_rgb(var(--violet-rgb)/0.9)]",
        accent: "bg-violet text-white hover:bg-violet/85",
        secondary:
          "border border-hairline-strong bg-white/[0.04] text-fg hover:border-white/25 hover:bg-white/[0.08]",
        ghost: "text-fg-muted hover:bg-white/[0.06] hover:text-fg",
        danger:
          "border border-danger/30 text-danger hover:border-danger/60 hover:bg-danger/10",
        link: "h-auto rounded-none px-0 text-fg underline-offset-4 hover:underline",
      },
      size: {
        sm: "h-9 px-4 text-[0.8125rem]",
        md: "h-11 px-5 text-sm",
        lg: "h-12 px-7 text-[0.9375rem]",
        icon: "size-10",
        "icon-sm": "size-8 [&_svg:not([class*='size-'])]:size-3.5",
      },
    },
    compoundVariants: [{ variant: "link", className: "h-auto px-0" }],
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
);

function Button({
  className,
  variant,
  size,
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}

export { Button, buttonVariants };
