import type { ReactNode } from "react";

/**
 * A page that is only words: a title, a line that says what it covers, then
 * short sections, each with its name beside it where there is room.
 */
export function PlainPage({ title, lead, updated, children }: { title: string; lead: string; updated: string; children: ReactNode }) {
  return (
    <article className="pt-(--header-h)">
      <div className="wrap pt-16 pb-24 md:pt-28 md:pb-40">
        <header className="grid gap-x-10 lg:grid-cols-12">
          <h1 className="text-title lg:col-span-12">{title}</h1>
          <p className="text-lead mt-6 max-w-[38rem] lg:col-span-7 lg:col-start-5 lg:mt-10">{lead}</p>
        </header>
        <div className="mt-14 md:mt-20">{children}</div>
        <p className="mt-10 grid gap-x-10 text-[0.8125rem] text-fg-subtle lg:grid-cols-12">
          <span className="lg:col-span-7 lg:col-start-5">Last changed on {updated}.</span>
        </p>
      </div>
    </article>
  );
}

export function PlainSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-x-10 gap-y-4 border-t border-hairline py-9 md:py-11 lg:grid-cols-12">
      <h2 className="text-subhead lg:col-span-4">{title}</h2>
      <div className="flex max-w-[38rem] flex-col gap-4 text-base leading-relaxed text-fg-muted lg:col-span-7 lg:col-start-5 [&_a]:text-fg [&_a]:underline [&_a]:decoration-white/30 [&_a]:underline-offset-4 [&_a]:transition-colors [&_a:hover]:decoration-lamp [&_li]:pl-1 [&_ul]:flex [&_ul]:list-disc [&_ul]:flex-col [&_ul]:gap-2 [&_ul]:pl-5 [&_ul]:marker:text-lamp-soft">
        {children}
      </div>
    </section>
  );
}
