import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db, listApplications, listSaved, notificationsForUser, activeSubscription, closingSoon } from "@/lib/store";
import { Stat, SectionTitle } from "@/components/ui";
import { deadlineLabel } from "@/lib/format";
import { dbReady } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function DashboardHome() {
  await dbReady;
  const user = requireUser();;
  const saved = listSaved(user.id);
  const apps = listApplications(user.id);
  const notif = notificationsForUser(user.id);
  const sub = activeSubscription(user.id);
  const plan = sub ? db.plans.find((p) => p.code === sub.planCode) : db.plans.find((p) => p.code === "FREE");
  const soon = closingSoon(5);

  return (
    <div className="space-y-6">
      {user.isGuest && (
        <div className="card card-pad bg-brand-soft border-blue-200 flex items-start justify-between gap-4 flex-wrap">
          <div className="text-sm">
            <div className="font-semibold text-ink">🎓 Free demo mode — no registration needed</div>
            <p className="text-muted mt-1">You have full access to the basic toolkit: catalog, AI matching, saved grants, application tracker, AI Grant Writer and budget generator. Create a free account to keep your data across devices and browsers.</p>
          </div>
          <Link href="/register" className="btn btn-primary btn-sm shrink-0">Create free account</Link>
        </div>
      )}
      <div>
        <h1 className="text-xl font-bold text-ink">Welcome back, {user.name} 👋</h1>
        <p className="text-sm text-muted mt-1">Plan: <strong>{plan?.name}</strong> · AI credits left this month: {plan && plan.aiCredits >= 0 ? plan.aiCredits : "unlimited"} · <Link className="link" href="/dashboard/billing">manage</Link></p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat value={saved.length} label="Saved grants" />
        <Stat value={apps.length} label="Tracked applications" hint={`${apps.filter((a) => ["submitted", "under_review"].includes(a.status)).length} in review`} />
        <Stat value={notif.filter((n) => n.kind === "deadline").length} label="Deadline reminders (14d)" />
        <Stat value={apps.filter((a) => a.status === "approved").length} label="Approved 🎉" />
        <Stat value={db.projects.filter((p) => p.userId === user.id).length} label="Projects" hint="AI Project Intake" />
        <Stat value={db.capitalStacks.filter((c) => db.projects.some((p) => p.id === c.projectId && p.userId === user.id)).length} label="Capital Stacks" hint="Blended Finance" />
        <Stat value={db.trackerEntries.filter((t) => t.userId === user.id).length} label="Tracker Entries" hint="Application Tracker" />
        <Stat value={db.loanPrograms.length} label="Loan Programs" hint="5-7-9% available" />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Link href="/dashboard/intake" className="card card-pad hover:border-brand transition-colors">
          <div className="text-2xl">🤖</div>
          <div className="text-sm font-semibold text-ink mt-2">AI Project Intake</div>
          <div className="text-xs text-muted mt-1">Describe your idea → structured Project Passport</div>
        </Link>
        <Link href="/dashboard/blended-finance" className="card card-pad hover:border-brand transition-colors">
          <div className="text-2xl">🧭</div>
          <div className="text-sm font-semibold text-ink mt-2">Blended Finance Wizard</div>
          <div className="text-xs text-muted mt-1">Description → plan → programs → application</div>
        </Link>
        <Link href="/dashboard/capital-stack" className="card card-pad hover:border-brand transition-colors">
          <div className="text-2xl">📈</div>
          <div className="text-sm font-semibold text-ink mt-2">Blended Finance</div>
          <div className="text-xs text-muted mt-1">Combine grants, loans & equity — capital stack</div>
        </Link>
        <Link href="/dashboard/loans-5-7-9" className="card card-pad hover:border-brand transition-colors">
          <div className="text-2xl">🏦</div>
          <div className="text-sm font-semibold text-ink mt-2">5-7-9% Loans</div>
          <div className="text-xs text-muted mt-1">State-supported lending — eligibility checker</div>
        </Link>
        <Link href="/dashboard/applications" className="card card-pad hover:border-brand transition-colors">
          <div className="text-2xl">✍️</div>
          <div className="text-sm font-semibold text-ink mt-2">Application Studio</div>
          <div className="text-xs text-muted mt-1">Split-screen editor with AI draft generation</div>
        </Link>
      </div>

      <section>
        <SectionTitle title="Deadlines closing soon" sub="From the full index — open calls with nearest deadlines." action={<Link className="btn btn-outline btn-sm" href="/grants?sort=deadline&open=1">Browse</Link>} />
        <div className="card divide-y divide-line">
          {soon.length === 0 && <div className="p-4 text-sm text-muted">Nothing closing in the current index.</div>}
          {soon.map((g) => {
            const dl = deadlineLabel(g.deadline_at, g.is_rolling);
            return (
              <Link key={g.id} href={`/grants/${g.slug}`} className="flex items-center justify-between gap-3 p-3.5 hover:bg-brand-soft/40 text-sm">
                <span className="font-medium text-ink truncate">{g.title} {g.is_demo && <span className="badge badge-demo">Demo</span>}</span>
                <span className={`badge ${dl.cls} shrink-0`}>{dl.text}</span>
              </Link>
            );
          })}
        </div>
      </section>

      <section>
        <SectionTitle title="Notifications" action={<Link className="btn btn-ghost btn-sm" href="/dashboard/notifications">All</Link>} />
        <div className="card divide-y divide-line">
          {notif.length === 0 && <div className="p-4 text-sm text-muted">No notifications — save grants or track applications to start receiving deadline reminders.</div>}
          {notif.slice(0, 5).map((n) => (
            <Link key={n.id} href={n.href} className="flex items-start gap-3 p-3.5 hover:bg-brand-soft/40 text-sm">
              <span>{n.kind === "deadline" ? "⏰" : "📋"}</span>
              <span><strong className="text-ink">{n.title}.</strong> <span className="text-muted">{n.body}</span></span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
