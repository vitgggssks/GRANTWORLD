import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { DashboardShell, NavItem } from "@/components/dashboard-shell";

export const metadata = { title: "User Dashboard" };

const NAV: NavItem[] = [
  { href: "/dashboard", label: "Overview", icon: "🏠" },
  { href: "/grants", label: "Global Grants", icon: "🌐" },
  { href: "/dashboard/intake", label: "AI Project Intake", icon: "🤖" },
  { href: "/dashboard/loans-5-7-9", label: "Affordable Loans 5-7-9%", icon: "🏦" },
  { href: "/dashboard/capital-stack", label: "Blended Finance", icon: "📊" },
  { href: "/dashboard/blended-finance", label: "Blended Finance Wizard", icon: "🧭" },
  { href: "/dashboard/capital-stack", label: "Capital Stack", icon: "📈" },
  { href: "/dashboard/applications", label: "Application Studio", icon: "✍️" },
  { href: "/dashboard/tracker", label: "Application Tracker", icon: "📋" },
  { href: "/dashboard/ai-writer", label: "AI Writer Bridge", icon: "🔀" },
  { href: "/dashboard/matching", label: "AI Grant Matching", icon: "🎯" },
  { href: "/dashboard/recommended", label: "Recommended", icon: "✨" },
  { href: "/dashboard/saved", label: "Saved Grants", icon: "★" },
  { href: "/dashboard/calendar", label: "Grant Calendar", icon: "📅" },
  { href: "/dashboard/budget-generator", label: "Budget Generator", icon: "💲" },
  { href: "/dashboard/documents", label: "Documents", icon: "📁" },
  { href: "/dashboard/organizations", label: "Organizations", icon: "🏢" },
  { href: "/dashboard/profile", label: "Profile", icon: "👤" },
  { href: "/dashboard/notifications", label: "Notifications", icon: "🔔" },
  { href: "/dashboard/billing", label: "Subscription & Billing", icon: "💳" },
  { href: "/dashboard/settings", label: "Account Settings", icon: "⚙️" }
];

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  let user = getUser();
  if (!user) {
    // FREE DEMO MODE: transparently provision an anonymous guest session —
    // no registration form, the visitor lands back here with full basic access.
    redirect("/api/v1/auth/guest-start?next=%2Fdashboard");
  }
  return (
    <DashboardShell nav={NAV} title={user.isGuest ? "Free Demo Mode" : "User Dashboard"} user={{ name: user.name, email: user.email, role: user.role }}>
      {children}
    </DashboardShell>
  );
}
