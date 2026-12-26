import type { Metadata } from "next";
import Link from "next/link";
import { PlainPage, PlainSection } from "@/components/plain-page";
import { LOUNGE } from "@/lib/data";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What Quantum Galaxy keeps when you sign up, book or enter a cup, who can see it, and how to change or delete it.",
};

// Every line here describes what the site really does. If what it stores, shows
// or sends changes, change this page (and its date) with it.
export default function PrivacyPage() {
  return (
    <PlainPage
      title="Privacy"
      lead="What we keep when you sign up, book the room or enter a cup, who else can see it, and how to change it."
      updated="26 December 2026"
    >
      <PlainSection title="What we keep">
        <ul>
          <li>Your name, phone number and email, and the username and avatar you pick.</li>
          <li>Your password, in a scrambled form that nobody can read back, not even us.</li>
          <li>Your bookings: the date, the time, how many play, the price and whether it&apos;s paid.</li>
          <li>Your points, tier, rewards and invites.</li>
          <li>The cups you enter, your partner and your results.</li>
          <li>Dates you ask to be told about, and the messages we write to you about your bookings, rewards and cups.</li>
        </ul>
        <p>You pay at the room, so this site never asks for a card or bank number.</p>
      </PlainSection>

      <PlainSection title="What it's for">
        <p>
          We use it to keep the room for you, to know who is coming, to reach you about a booking or a cup, and to count your
          points and rewards. We don&apos;t sell it, and we don&apos;t pass it to advertisers.
        </p>
      </PlainSection>

      <PlainSection title="Who can see it">
        <ul>
          <li>
            Anyone can see the usernames, avatars and results of the people in a cup. They are on the <Link href="/arena">Arena</Link>{" "}
            page and on the pictures and videos people share from it. Don&apos;t want your real name there? Pick a username that
            isn&apos;t your name.
          </li>
          <li>
            If you join with a friend&apos;s invite code, that friend sees your name, username and member number, and whether you&apos;ve
            played yet. You see their name and username.
          </li>
          <li>The rest is seen only by you and by the people who run the room.</li>
        </ul>
      </PlainSection>

      <PlainSection title="Where it's kept">
        <p>
          Three companies run the computers behind this site for us. Cloudflare sends you the pages, Render runs the bookings, and
          Supabase keeps the data. Bookings and data are in Singapore.
        </p>
        <p>
          Messages between us go through WhatsApp. The map on the home page comes from Google, so Google can tell that your browser
          asked for it.
        </p>
      </PlainSection>

      <PlainSection title="What your browser keeps">
        <p>
          When you sign in, your browser keeps a key that leaves you signed in for up to 14 days. Signing out removes it. It also
          remembers small things, such as whether you&apos;ve seen the intro. The site has no adverts and no tracking.
        </p>
      </PlainSection>

      <PlainSection title="How long we keep it">
        <p>
          For as long as you have an account. Ask us to delete the account and we delete what goes with it, except the payment
          records that the law asks us to keep.
        </p>
      </PlainSection>

      <PlainSection title="If you're under 18">
        <p>Ask a parent or guardian before you make an account. They can message us about it at any time.</p>
      </PlainSection>

      <PlainSection title="See, change or delete it">
        <p>
          You can change your username, avatar and password in <Link href="/player/settings">your settings</Link>. For your name, email
          or phone number, for a copy of what we keep, or to delete your account, message us on{" "}
          <a href={LOUNGE.whatsapp} target="_blank" rel="noreferrer">
            WhatsApp
          </a>{" "}
          or call <a href={LOUNGE.phoneHref}>{LOUNGE.phone}</a>. We&apos;ll check that it&apos;s you first.
        </p>
      </PlainSection>
    </PlainPage>
  );
}
