import { cn } from "cn";

/** An on/off switch. Give it a visible label with `aria-labelledby`, or `aria-label`. */
export function Switch({
  checked,
  onCheckedChange,
  className,
  ...props
}: Omit<React.ComponentProps<"button">, "onChange" | "role" | "type"> & {
  checked: boolean;
  onCheckedChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        "relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors duration-200 outline-none",
        "focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-canvas",
        "disabled:cursor-not-allowed disabled:opacity-40",
        checked ? "border-transparent bg-success" : "border-hairline-strong bg-white/[0.06]",
        className,
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className={cn(
          "absolute top-1/2 left-1 size-5 -translate-y-1/2 rounded-full transition-[translate,background-color] duration-200 ease-out-expo",
          checked ? "translate-x-[1.15rem] bg-void" : "bg-fg-muted",
        )}
      />
    </button>
  );
}
