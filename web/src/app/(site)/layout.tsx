import { AuthDialog } from "@/components/modals/auth-dialog";
import { BookingModal } from "@/components/modals/booking-modal";
import { PassModal } from "@/components/modals/pass-modal";
import { TicketModal } from "@/components/modals/ticket-modal";
import { ProfileDrawer } from "@/components/account/profile-drawer";
import { OnboardingTour } from "@/components/onboarding-tour";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { StaffRedirect } from "@/components/staff/staff-redirect";
import { SmoothScroll } from "@/components/smooth-scroll";

/** The customer site: top bar, footer, account drawer and booking flow,
 *  on Lenis smooth scrolling (off for reduced motion). */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <SmoothScroll>
      <StaffRedirect />
      <SiteHeader />
      <main id="main" className="relative">
        {children}
      </main>
      <SiteFooter />
      <ProfileDrawer />
      <AuthDialog />
      <PassModal />
      <BookingModal />
      <TicketModal />
      <OnboardingTour />
    </SmoothScroll>
  );
}
