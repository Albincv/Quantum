import type { Metadata } from "next";
import Link from "next/link";
import { PlainPage, PlainSection } from "@/components/plain-page";
import { LOUNGE, START_GRACE_MINUTES, VR_TURN_MINUTES } from "@/lib/data";

export const metadata: Metadata = {
  title: "House rules",
  description: "Coming late, changing your plans, paying, VR and looking after the room at Quantum Galaxy, Changanassery.",
};

export default function RulesPage() {
  return (
    <PlainPage
      title="House rules"
      lead="One room, one group at a time. A few things that keep the evening good for you and for the group after you."
      updated="26 December 2026"
    >
      <PlainSection title="Your time">
        <p>
          The room is yours from the hour you booked, for up to {LOUNGE.room.seats} players. If you come late, your time still ends when
          it was going to, because another group may be next.
        </p>
        <p>
          We take bookings from 4&nbsp;pm, the last start is 11&nbsp;pm and we close at midnight. You can book an hour that has just
          begun until {START_GRACE_MINUTES} minutes past.
        </p>
      </PlainSection>

      <PlainSection title="Changing your plans">
        <p>
          Move or cancel a booking yourself on <Link href="/player/bookings">your bookings</Link> page. Please do it as soon as you know:
          someone may be waiting for that evening.
        </p>
      </PlainSection>

      <PlainSection title="Paying">
        <p>
          Pay when you come in. Nothing is charged on this site. The price depends on how many of you play, so book for everyone who
          will.
        </p>
      </PlainSection>

      <PlainSection title="Looking after the room">
        <ul>
          <li>Be gentle with the controllers, the headset and the screen. If something breaks or stops working, tell us right away.</li>
          <li>Keep food and drinks away from the console and the controllers.</li>
          <li>No smoking, vaping, alcohol or drugs.</li>
        </ul>
      </PlainSection>

      <PlainSection title="In VR">
        <ul>
          <li>There is one headset, so you take turns of {VR_TURN_MINUTES} minutes while the others play.</li>
          <li>Put the wrist straps on, and keep the floor around you clear.</li>
          <li>Feel dizzy or sick? Take the headset off and sit down.</li>
        </ul>
      </PlainSection>

      <PlainSection title="Cup nights">
        <p>
          Be here by the check-in time on the cup&apos;s page, or your seat goes to the next in line. Each cup has its own rules in the{" "}
          <Link href="/arena">Arena</Link>.
        </p>
      </PlainSection>

      <PlainSection title="Be good company">
        <p>
          Be kind to the people you play with, to the neighbours and to us. If someone spoils the evening for others, we may ask them to
          leave.
        </p>
      </PlainSection>

      <PlainSection title="Questions">
        <p>
          Message us on{" "}
          <a href={LOUNGE.whatsapp} target="_blank" rel="noreferrer">
            WhatsApp
          </a>{" "}
          or call <a href={LOUNGE.phoneHref}>{LOUNGE.phone}</a>. What we do with your details is on the <Link href="/privacy">privacy</Link>{" "}
          page.
        </p>
      </PlainSection>
    </PlainPage>
  );
}
