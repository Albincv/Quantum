import * as React from "react";
import { cn } from "cn";

const control =
  "w-full rounded-xl border border-hairline-strong bg-white/[0.03] px-3.5 text-sm text-fg transition-[border-color,box-shadow,background-color] duration-200 outline-none placeholder:text-fg-subtle hover:border-white/20 focus-visible:border-focus/70 focus-visible:bg-white/[0.05] focus-visible:ring-4 focus-visible:ring-focus/15 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-danger/60";

export function Input({
  className,
  type,
  ...props
}: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(control, "h-11", className)}
      {...props}
    />
  );
}

export function Textarea({
  className,
  ...props
}: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(control, "min-h-24 py-2.5", className)}
      {...props}
    />
  );
}

export function NativeSelect({
  className,
  children,
  ...props
}: React.ComponentProps<"select">) {
  return (
    <select
      data-slot="select"
      className={cn(control, "h-11 cursor-pointer bg-surface", className)}
      {...props}
    >
      {children}
    </select>
  );
}

/** Label + control + hint. Keeps every form on the same rhythm. */
export function Field({
  label,
  htmlFor,
  hint,
  error,
  tone = "default",
  className,
  children,
}: {
  label: React.ReactNode;
  htmlFor?: string;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  tone?: "default" | "success" | "danger";
  className?: string;
  children: React.ReactNode;
}) {
  const message = error || hint;
  const messageTone = error
    ? "text-danger"
    : tone === "success"
      ? "text-success"
      : tone === "danger"
        ? "text-danger"
        : "text-fg-subtle";
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <label
        htmlFor={htmlFor}
        className="text-[0.8125rem] font-medium text-fg-muted"
      >
        {label}
      </label>
      {children}
      {message ? (
        <p className={cn("text-xs leading-relaxed", messageTone)} aria-live="polite">
          {message}
        </p>
      ) : null}
    </div>
  );
}
