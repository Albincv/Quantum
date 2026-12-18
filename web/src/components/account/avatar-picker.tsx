"use client";

import Image from "next/image";
import { Check } from "lucide-react";
import { cn } from "cn";
import { AVATAR_LABELS, AVATARS, avatarUrl } from "@/lib/data";

/** The 15 preset avatars, as a single-choice grid. */
export function AvatarPicker({
  value,
  onChange,
  label = "Avatar",
  className,
}: {
  value: string;
  onChange: (id: string) => void;
  label?: string;
  className?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn("grid grid-cols-5 gap-2", className)}
    >
      {AVATARS.map((id) => {
        const active = value === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={AVATAR_LABELS[id]}
            title={AVATAR_LABELS[id]}
            onClick={() => onChange(id)}
            className={cn(
              "relative aspect-square overflow-hidden rounded-xl transition-[opacity,box-shadow,transform] duration-200 outline-none focus-visible:ring-2 focus-visible:ring-focus",
              active
                ? "opacity-100 ring-2 ring-lamp ring-offset-2 ring-offset-canvas"
                : "opacity-55 ring-1 ring-white/10 hover:opacity-100",
            )}
          >
            <Image
              src={avatarUrl(id)}
              alt=""
              fill
              sizes="72px"
              className="object-cover"
            />
            {active && (
              <span className="absolute right-1 bottom-1 grid size-4 place-items-center rounded-full bg-lamp text-on-lamp">
                <Check className="size-2.5" strokeWidth={3} />
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
