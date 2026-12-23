import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/components/auth-provider";
import { SITE_URL } from "@/lib/data";

/* One family for the whole site: Archivo, with its width axis (62–125).
   Display lines are set wide and light, reading text at normal width. */
const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  axes: ["wdth"],
  display: "swap",
});

const TITLE = "Quantum Galaxy · Private PS5 and VR room in Changanassery";
const DESCRIPTION =
  "Book the whole room: PlayStation 5, VR, four seats and drinks at the counter. Open 4 pm to midnight in Changanassery.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: TITLE,
    template: "%s · Quantum Galaxy",
  },
  description: DESCRIPTION,
  openGraph: {
    type: "website",
    title: TITLE,
    description: DESCRIPTION,
    siteName: "Quantum Galaxy",
    images: ["/images/og-quantum-galaxy.jpg"],
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: ["/images/og-quantum-galaxy.jpg"],
  },
};

export const viewport: Viewport = {
  themeColor: "#06080f",
  colorScheme: "dark",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${archivo.variable} dark`} suppressHydrationWarning>
      <body className="min-h-dvh">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[130] focus:rounded-full focus:bg-lamp focus:px-5 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-on-lamp"
        >
          Skip to content
        </a>
        {/* The customer site's chrome lives in app/(site)/layout.tsx;
            the staff desk has its own bare layout in app/staff/layout.tsx. */}
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
