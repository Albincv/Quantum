import {
  CalendarDays,
  Gift,
  LayoutGrid,
  Settings,
  Trophy,
  Users,
  type LucideIcon,
} from "lucide-react";

export type PlayerNavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
};

/** The member area. Shared by the profile drawer and the hub sub-navigation. */
export const PLAYER_NAV: PlayerNavItem[] = [
  { href: "/player", label: "Overview", icon: LayoutGrid },
  { href: "/player/bookings", label: "Bookings", icon: CalendarDays },
  { href: "/player/rewards", label: "Rewards", icon: Gift },
  { href: "/player/tournaments", label: "Tournaments", icon: Trophy },
  { href: "/player/referrals", label: "Referrals", icon: Users },
  { href: "/player/settings", label: "Settings", icon: Settings },
];

export function isActivePath(pathname: string, href: string): boolean {
  if (href === "/player") return pathname === "/player";
  return pathname === href || pathname.startsWith(`${href}/`);
}
