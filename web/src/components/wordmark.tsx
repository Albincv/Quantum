import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";
import qgLogo from "@/assets/qg-mark.webp";

/**
 * The QG monogram. The artwork is transparent with its own glow, so it sits on
 * any surface; size it with a `size-*` class, up to size-16: it is
 * assets/qg-logo.png made 192 pixels wide, sharp there on any phone.
 */
export function BrandMark({
  className,
  preload = false,
}: {
  className?: string;
  /** Fetch early: for marks visible on first paint (the header). */
  preload?: boolean;
}) {
  return (
    <Image
      src={qgLogo}
      alt=""
      aria-hidden="true"
      width={96}
      height={96}
      preload={preload}
      draggable={false}
      className={cn("size-6 shrink-0 select-none object-contain", className)}
    />
  );
}

/** The mark and the name, linking home. Takes the colour of the text around it. */
export function Wordmark({ className, preload = false }: { className?: string; preload?: boolean }) {
  return (
    <Link
      href="/"
      aria-label="Quantum Galaxy home"
      className={cn(
        "group inline-flex min-h-11 items-center gap-2.5 rounded-full text-fg outline-none focus-visible:ring-2 focus-visible:ring-focus",
        className,
      )}
    >
      <BrandMark preload={preload} className="size-8 transition-transform duration-700 ease-out-expo group-hover:rotate-[-8deg]" />
      <span className="text-[0.9375rem] font-semibold tracking-[-0.02em] whitespace-nowrap [font-stretch:115%] max-[359px]:hidden">
        Quantum Galaxy
      </span>
    </Link>
  );
}
