import type { Metadata } from "next";
import { ArenaClient } from "@/components/arena/arena-client";

const TITLE = "PS5 cups at Quantum Galaxy, Changanassery";
const DESCRIPTION = "Enter a cup 1v1 or 2v2, follow the bracket live and see who won.";

// What a shared link shows. A link to one cup (?cup=) gets the cup's own title,
// facts and picture instead, from cloudflare/cup-card.js, which needs every tag here.
export const metadata: Metadata = {
  title: "Arena",
  description: DESCRIPTION,
  openGraph: {
    type: "website",
    title: TITLE,
    description: DESCRIPTION,
    siteName: "Quantum Galaxy",
    url: "/arena",
    images: [{ url: "/images/og/arena.jpg", width: 1200, height: 630, alt: "The trophy at the top of its bracket" }],
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: [{ url: "/images/og/arena.jpg", alt: "The trophy at the top of its bracket" }],
  },
};

export default function ArenaPage() {
  return <ArenaClient />;
}
