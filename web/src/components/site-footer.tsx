import { BackToTop } from "@/components/back-to-top";
import { SmoothLink } from "@/components/smooth-scroll";
import { LOUNGE } from "@/lib/data";

const LINKS = [
  { href: "/#room", label: "The room" },
  { href: "/#games", label: "Games" },
  { href: "/#pricing", label: "Prices" },
  { href: "/#membership", label: "Membership" },
  { href: "/arena", label: "Arena" },
  { href: "/player", label: "Your account" },
];

/** The small print, on the last line of every page. */
const PAPERS = [
  { href: "/rules", label: "House rules" },
  { href: "/privacy", label: "Privacy" },
];

const CONTACT = [
  { href: LOUNGE.phoneHref, label: LOUNGE.phone, external: false },
  { href: LOUNGE.whatsapp, label: "WhatsApp", external: true },
  { href: LOUNGE.instagram, label: "Instagram", external: true },
  { href: LOUNGE.address.maps, label: "Directions", external: true },
];

/**
 * Midnight, the end of the evening. On the home page the particles become a
 * galaxy behind it (data-sky="footer"); everywhere else it is the night. The
 * name runs the full width at the foot of the page. On a phone the links sit
 * two to a row, and on the home page the address, contacts and hours give way
 * to the galaxy, since the visit section above has just shown them
 * (footer-repeat in globals.css).
 */
export function SiteFooter() {
  return (
    <footer data-sky="footer" className="site-footer no-print relative isolate flex flex-col overflow-hidden text-fg">
      <div className="wrap grid gap-x-8 gap-y-10 pt-20 pb-14 sm:grid-cols-2 sm:gap-y-12 md:pt-32 lg:grid-cols-12">
        <p className="max-w-[16ch] text-[clamp(1.75rem,1.1rem+1.8vw,2.75rem)] leading-[1.02] font-light tracking-[-0.035em] [font-stretch:120%] sm:col-span-2 lg:col-span-4">
          Open every evening, four to midnight.
        </p>

        <nav aria-label="Footer" className="lg:col-span-2 lg:col-start-6">
          {/* Raised by the half of each link's touch height above its text,
              so the first link lines up with the tops of the other columns. */}
          <ul className="-mt-2.5 grid grid-cols-2 gap-x-6 sm:flex sm:flex-col">
            {LINKS.map((link) => (
              <li key={link.href}>
                <SmoothLink
                  href={link.href}
                  className="inline-flex min-h-11 items-center text-[0.9375rem] text-fg-muted transition-colors duration-300 hover:text-fg"
                >
                  {link.label}
                </SmoothLink>
              </li>
            ))}
          </ul>
        </nav>

        <div className="footer-repeat flex flex-col gap-4 lg:col-span-3">
          <address className="flex flex-col text-[0.9375rem] leading-relaxed text-fg not-italic">
            <span>{LOUNGE.address.line1}</span>
            <span className="text-fg-muted">{LOUNGE.address.line2}</span>
          </address>
          <ul className="-mb-2.5 flex flex-col">
            {CONTACT.map((item) => (
              <li key={item.label}>
                <a
                  href={item.href}
                  {...(item.external ? { target: "_blank", rel: "noreferrer" } : {})}
                  className="inline-flex min-h-11 items-center text-[0.9375rem] text-fg-muted transition-colors duration-300 hover:text-fg tnum"
                >
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </div>

        <dl className="footer-repeat flex flex-col gap-4 lg:col-span-2">
          {LOUNGE.hours.map((row) => (
            <div key={row.label} className="flex flex-col gap-0.5">
              <dt className="text-label">{row.label}</dt>
              <dd className="text-[0.9375rem] text-fg tnum">{row.value}</dd>
            </div>
          ))}
        </dl>
      </div>

      {/* Room for the galaxy on the home page. */}
      <div aria-hidden="true" className="flex-1" />

      <div className="wrap @container">
        <p aria-hidden="true" className="footer-name select-none">
          Quantum Galaxy
        </p>
        <div className="flex flex-col gap-1 border-t border-hairline py-5 text-[0.8125rem] text-fg-subtle sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} Quantum Galaxy, Changanassery</p>
          <div className="-my-2 flex items-center gap-x-6">
            {PAPERS.map((link) => (
              <SmoothLink key={link.href} href={link.href} className="inline-flex min-h-11 items-center transition-colors duration-300 hover:text-fg">
                {link.label}
              </SmoothLink>
            ))}
            <BackToTop className="max-sm:ml-auto" />
          </div>
        </div>
      </div>
    </footer>
  );
}
