import { ArrowUpRight, MessageCircle, Navigation, Phone } from "lucide-react";
import { LOUNGE } from "@/lib/data";

const CONTACT = [
  { href: LOUNGE.phoneHref, label: "Call", value: LOUNGE.phone, external: false },
  { href: LOUNGE.whatsapp, label: "WhatsApp", value: "Message the desk", external: true },
  { href: LOUNGE.instagram, label: "Instagram", value: LOUNGE.instagramHandle, external: true },
];

/** On a phone: the three things you do from here, each a thumb-sized button. */
const ACTIONS = [
  { href: LOUNGE.address.maps, label: "Directions", icon: Navigation, external: true },
  { href: LOUNGE.phoneHref, label: "Call", icon: Phone, external: false },
  { href: LOUNGE.whatsapp, label: "WhatsApp", icon: MessageCircle, external: true },
];

/**
 * Eleven o'clock: the way there. The map in a large frame, set to the night,
 * and beside it the address, the hours and the ways to reach the desk. On a
 * phone it runs top to bottom: the address and three buttons (directions,
 * call, WhatsApp), the map, then the hours.
 */
export function Visit() {
  return (
    <section
      id="visit"
      data-sky="visit"
      aria-labelledby="visit-title"
      className="relative py-28 md:py-40 tall:pt-24 tall:pb-[calc(6rem+env(safe-area-inset-bottom))]"
    >
      <div className="wrap grid gap-10 lg:grid-cols-12 lg:grid-rows-[auto_1fr] lg:gap-x-10 lg:gap-y-12">
        <div className="lg:col-span-4">
          <h2 id="visit-title" className="text-title max-w-[10ch]">
            Find the room.
          </h2>
          <address className="mt-8 text-[1.25rem] leading-snug font-light tracking-[-0.02em] text-fg not-italic [font-stretch:110%] tall:mt-6">
            {LOUNGE.address.line1}
            <br />
            {LOUNGE.address.line2}
          </address>
          <a
            href={LOUNGE.address.maps}
            target="_blank"
            rel="noreferrer"
            className="mt-5 hidden h-11 items-center gap-1.5 rounded-full px-5 text-[0.9375rem] font-medium text-fg outline-none ring-1 ring-hairline-strong transition-colors hover:ring-fg focus-visible:ring-2 focus-visible:ring-focus lg:inline-flex"
          >
            Get directions
            <ArrowUpRight aria-hidden="true" className="size-4" />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>

          <ul className="mt-7 grid grid-cols-3 gap-2.5 lg:hidden">
            {ACTIONS.map(({ href, label, icon: Icon, external }) => (
              <li key={label}>
                <a
                  href={href}
                  {...(external ? { target: "_blank", rel: "noreferrer" } : {})}
                  className="btn-outline flex h-[4.5rem] flex-col items-center justify-center gap-1.5 rounded-[1.25rem] text-[0.875rem] outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  <Icon aria-hidden="true" className="size-[1.125rem] text-lamp-soft" />
                  {label}
                  {external ? <span className="sr-only"> (opens in a new tab)</span> : null}
                </a>
              </li>
            ))}
          </ul>
        </div>

        <div className="lg:col-span-8 lg:col-start-5 lg:row-span-2 lg:row-start-1">
          <div className="relative h-[24rem] overflow-hidden rounded-[2rem] ring-1 ring-hairline sm:h-[30rem] lg:h-full lg:min-h-[36rem] tall:h-[clamp(14rem,34svh,22rem)] tall:rounded-[1.5rem]">
            <iframe
              title="Map showing Quantum Galaxy in Nadakkapadam, Changanassery"
              src={LOUNGE.address.mapEmbed}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              className="absolute inset-0 size-full border-0 [filter:invert(0.9)_hue-rotate(185deg)_saturate(0.6)_brightness(0.85)_contrast(0.95)]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(80%_70%_at_50%_50%,transparent_45%,rgb(var(--night-rgb)/0.55))]"
            />
          </div>
        </div>

        <div className="lg:col-span-4 lg:row-start-2">
          <dl className="flex flex-col gap-4 tall:gap-3">
            {LOUNGE.hours.map((row) => (
              <div key={row.label} className="flex items-baseline justify-between gap-6 text-[0.9375rem]">
                <dt className="text-fg-subtle">{row.label}</dt>
                <dd className="text-fg tnum">{row.value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-6 text-[0.875rem] leading-relaxed text-fg-muted tall:mt-4">Come ten minutes early to check in.</p>

          <ul className="mt-12 hidden flex-col lg:flex">
            {CONTACT.map((item) => (
              <li key={item.label}>
                <a
                  href={item.href}
                  {...(item.external ? { target: "_blank", rel: "noreferrer" } : {})}
                  className="group flex min-h-12 items-center justify-between gap-6 border-t border-hairline text-[0.9375rem]"
                >
                  <span className="text-fg-subtle">{item.label}</span>
                  <span className="text-fg tnum transition-colors group-hover:text-lamp-soft">{item.value}</span>
                </a>
              </li>
            ))}
          </ul>
          <a
            href={LOUNGE.instagram}
            target="_blank"
            rel="noreferrer"
            className="mt-3 inline-flex min-h-11 items-center gap-1.5 text-[0.9375rem] text-fg-muted transition-colors hover:text-fg lg:hidden"
          >
            {LOUNGE.instagramHandle} on Instagram
            <ArrowUpRight aria-hidden="true" className="size-4" />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </div>
      </div>
    </section>
  );
}
