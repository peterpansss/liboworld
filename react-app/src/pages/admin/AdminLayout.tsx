import { useEffect, useState, lazy, Suspense } from 'react';
import type { CSSProperties } from 'react';
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { AdminGuard } from './AdminGuard';
import { signOutAdmin } from '../../lib/adminApi';
import { colors } from '../../theme';
import './AdminLayout.css';

const DashboardPage = lazy(() => import('./DashboardPage').then((m) => ({ default: m.DashboardPage })));
const GiveawaysPage = lazy(() => import('./GiveawaysPage').then((m) => ({ default: m.GiveawaysPage })));
const PastGiveawaysPage = lazy(() => import('./PastGiveawaysPage').then((m) => ({ default: m.PastGiveawaysPage })));
const GiveawayTemplatesPage = lazy(() => import('./GiveawayTemplatesPage').then((m) => ({ default: m.GiveawayTemplatesPage })));
const ReferralCodesPage = lazy(() => import('./ReferralCodesPage').then((m) => ({ default: m.ReferralCodesPage })));
const UsersPage = lazy(() => import('./UsersPage').then((m) => ({ default: m.UsersPage })));
const ActivityPage = lazy(() => import('./ActivityPage').then((m) => ({ default: m.ActivityPage })));
const SocialPage = lazy(() => import('./SocialPage').then((m) => ({ default: m.SocialPage })));
const AiCoachPage = lazy(() => import('./AiCoachPage').then((m) => ({ default: m.AiCoachPage })));
const SubscriptionsPage = lazy(() => import('./SubscriptionsPage').then((m) => ({ default: m.SubscriptionsPage })));
const ExercisesPage = lazy(() => import('./ExercisesPage').then((m) => ({ default: m.ExercisesPage })));
const WorkoutsPage = lazy(() => import('./WorkoutsPage').then((m) => ({ default: m.WorkoutsPage })));
const ChallengesPage = lazy(() => import('./ChallengesPage').then((m) => ({ default: m.ChallengesPage })));
const CyclesPage = lazy(() => import('./CyclesPage').then((m) => ({ default: m.CyclesPage })));
const PayoutsPage = lazy(() => import('./PayoutsPage').then((m) => ({ default: m.PayoutsPage })));
const RewardsPage = lazy(() => import('./RewardsPage').then((m) => ({ default: m.RewardsPage })));
const ShopPage = lazy(() => import('./ShopPage').then((m) => ({ default: m.ShopPage })));
const PartnerOffersPage = lazy(() => import('./PartnerOffersPage').then((m) => ({ default: m.PartnerOffersPage })));
const ProgramsPage = lazy(() => import('./ProgramsPage').then((m) => ({ default: m.ProgramsPage })));
const ReportedFoodsPage = lazy(() => import('./ReportedFoodsPage').then((m) => ({ default: m.ReportedFoodsPage })));
const AppVersionPage = lazy(() => import('./AppVersionPage').then((m) => ({ default: m.AppVersionPage })));
const MfaPage = lazy(() => import('./MfaPage').then((m) => ({ default: m.MfaPage })));

const NAV = [
  { to: '/admin', label: 'Dashboard', end: true },
  { to: '/admin/exercises', label: 'Exercises' },
  { to: '/admin/workouts', label: 'Workouts' },
  { to: '/admin/programs', label: 'Programs' },
  { to: '/admin/reported-foods', label: 'Reported foods' },
  { to: '/admin/challenges', label: 'Challenges' },
  { to: '/admin/cycles', label: 'Cycles' },
  { to: '/admin/payouts', label: 'Payouts' },
  { to: '/admin/rewards', label: 'Rewards' },
  { to: '/admin/shop', label: 'Shop' },
  { to: '/admin/partner-offers', label: 'Partner offers' },
  { to: '/admin/giveaways', label: 'Giveaways' },
  { to: '/admin/past-giveaways', label: 'Past giveaways' },
  { to: '/admin/giveaway-templates', label: 'Giveaway Templates' },
  { to: '/admin/users', label: 'Users' },
  { to: '/admin/activity', label: 'Activity' },
  { to: '/admin/ai-coach', label: 'AI Coach' },
  { to: '/admin/social', label: 'Social' },
  { to: '/admin/subscriptions', label: 'Subscriptions' },
  { to: '/admin/referral-codes', label: 'Referral Codes' },
  { to: '/admin/app-version', label: 'App version' },
  { to: '/admin/mfa', label: 'Security · MFA' },
];

function Shell() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  // Phones show the current page name on the menu button.
  const current = NAV.find((n) => (n.end ? pathname.replace(/\/$/, '') === n.to : pathname.startsWith(n.to)))?.label ?? 'Menu';

  useEffect(() => {
    const prev = document.title;
    document.title = 'Libo Admin';

    // Inject noindex meta so this route never gets indexed even if leaked.
    let meta = document.querySelector('meta[name="robots"]');
    const prevContent = meta?.getAttribute('content') ?? null;
    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'robots');
      document.head.appendChild(meta);
    }
    meta.setAttribute('content', 'noindex,nofollow,noarchive,nosnippet');

    return () => {
      document.title = prev;
      if (prevContent === null) meta?.remove();
      else meta?.setAttribute('content', prevContent);
    };
  }, []);

  const signOut = async () => {
    await signOutAdmin();
    navigate('/admin');
  };

  return (
    <div
      className="admin-shell"
      style={{ background: colors.bg, color: colors.text, '--admin-border': colors.border, '--admin-text': colors.text } as CSSProperties}
    >
      <aside className="admin-aside" style={{ background: colors.bg2, borderRight: `1px solid ${colors.border}` }}>
        <div className="admin-brand-row">
          <div>
            <div
              style={{
                fontFamily: 'Barlow Condensed, sans-serif',
                fontSize: 26,
                fontWeight: 800,
                textTransform: 'uppercase',
                letterSpacing: 0.5,
                marginBottom: 4,
                padding: '0 8px',
              }}
            >
              Libo
            </div>
            <div style={{ fontSize: 11, fontWeight: 600, color: colors.accent, letterSpacing: 1, textTransform: 'uppercase', marginBottom: 28, padding: '0 8px' }}>
              Admin
            </div>
          </div>
          <button className="admin-menu-btn" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}>
            {current} <span aria-hidden>{menuOpen ? '✕' : '☰'}</span>
          </button>
        </div>

        <div className={`admin-nav-wrap${menuOpen ? ' open' : ''}`}>
          <nav style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMenuOpen(false)}
                style={({ isActive }) => ({
                  padding: '10px 12px',
                  borderRadius: 10,
                  fontSize: 14,
                  fontWeight: 600,
                  textDecoration: 'none',
                  color: isActive ? colors.text : colors.muted,
                  background: isActive ? colors.bg3 : 'transparent',
                  transition: 'background 120ms ease, color 120ms ease',
                })}
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div style={{ marginTop: 'auto', paddingTop: 24 }}>
            <button
              onClick={signOut}
              style={{
                width: '100%',
                background: 'transparent',
                border: `1px solid ${colors.border}`,
                color: colors.muted,
                padding: '10px 12px',
                borderRadius: 10,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Sign out
            </button>
          </div>
        </div>
      </aside>

      <main className="admin-main">
        <Suspense fallback={<div style={{ color: colors.muted }}>Loading…</div>}>
          <Routes>
            <Route index element={<DashboardPage />} />
            <Route path="exercises" element={<ExercisesPage />} />
            <Route path="workouts" element={<WorkoutsPage />} />
            <Route path="programs" element={<ProgramsPage />} />
            <Route path="reported-foods" element={<ReportedFoodsPage />} />
            <Route path="challenges" element={<ChallengesPage />} />
            <Route path="cycles" element={<CyclesPage />} />
            <Route path="payouts" element={<PayoutsPage />} />
            <Route path="rewards" element={<RewardsPage />} />
            <Route path="shop" element={<ShopPage />} />
            <Route path="partner-offers" element={<PartnerOffersPage />} />
            <Route path="giveaways" element={<GiveawaysPage />} />
            <Route path="past-giveaways" element={<PastGiveawaysPage />} />
            <Route path="giveaway-templates" element={<GiveawayTemplatesPage />} />
            <Route path="users" element={<UsersPage />} />
            <Route path="activity" element={<ActivityPage />} />
            <Route path="ai-coach" element={<AiCoachPage />} />
            <Route path="social" element={<SocialPage />} />
            <Route path="subscriptions" element={<SubscriptionsPage />} />
            <Route path="referral-codes" element={<ReferralCodesPage />} />
            <Route path="app-version" element={<AppVersionPage />} />
            <Route path="mfa" element={<MfaPage />} />
            <Route path="*" element={<Navigate to="" replace />} />
          </Routes>
        </Suspense>
      </main>
    </div>
  );
}

export default function AdminLayout() {
  return (
    <AdminGuard>
      <Shell />
    </AdminGuard>
  );
}
