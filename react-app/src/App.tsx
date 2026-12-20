import { lazy, Suspense, useEffect } from 'react';
import { SHOP_PUBLIC } from './config/shop';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';

// Scroll to top on route change — or smooth-scroll to a #hash target when the
// URL carries one (e.g. the nav CTA links to "/#hero-capture", the money
// challenge page uses "#reserve").
//
// The anchor hunt retries across frames rather than looking exactly once. A
// single rAF was enough for eager routes but never for a lazy one: at that
// moment the Suspense fallback is still mounted, the target does not exist,
// and the effect silently fell back to the top of the page. That made every
// deep link into a lazily-loaded page — /terms#early-access from the founding
// funnel and the checkout consent line, /rules#payout — land at the top,
// which is the exact behaviour the deep link exists to avoid.
// Gives up after HASH_SCROLL_TIMEOUT_MS and scrolls to top, so a stale or
// misspelled anchor still leaves the reader somewhere sensible.
// How long to keep looking for a #hash target before giving up and going to
// the top. Long enough for a lazy chunk to arrive on a slow connection, short
// enough that a bad anchor doesn't leave the page feeling stuck.
const HASH_SCROLL_TIMEOUT_MS = 3_000;

function ScrollToTop() {
  const { pathname, hash } = useLocation();
  // SPA page view (Meta-Pixel-Setup Step 2): without this the pixel counts one
  // page per session and the five-locale funnel collapses in every report. GA4
  // is sent the same way, since gtag only auto-counts the page it loaded on.
  // No-ops for any category the visitor did not opt into; guarded against the
  // init double-fire.
  useEffect(() => {
    trackPageView(pathname);
  }, [pathname]);
  useEffect(() => {
    if (!hash) {
      window.scrollTo(0, 0);
      return;
    }
    const id = decodeURIComponent(hash.slice(1));
    const deadline = Date.now() + HASH_SCROLL_TIMEOUT_MS;
    let frame = 0;
    const hunt = () => {
      const el = document.getElementById(id);
      if (el) {
        const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        el.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
        return;
      }
      if (Date.now() < deadline) {
        frame = requestAnimationFrame(hunt);
        return;
      }
      window.scrollTo(0, 0);
    };
    frame = requestAnimationFrame(hunt);
    // Cancelled on unmount and on any further navigation, so a hunt for a
    // never-arriving anchor cannot outlive the route that started it.
    return () => cancelAnimationFrame(frame);
  }, [pathname, hash]);
  return null;
}

// Marketing pages
import Landing from './pages/Landing';
import { isPrelaunch, FUNNEL_PAGES_ENABLED } from './config/launchMode';
import FoundingCheckoutProvider from './components/funnel/FoundingCheckoutProvider';
import CursorFollower from './components/CursorFollower';
import ConsentBanner from './components/ConsentBanner';
import OfferExitPopup from './components/offer/OfferExitPopup';
import TapToPlayVideos from './components/TapToPlayVideos';
import { initConsent, trackPageView } from './lib/consent';
import { captureAttribution } from './lib/signupAttribution';

// Re-apply whatever the visitor chose on a previous visit (per category).
// Nothing loads without a stored opt-in — GA4 and the Meta Pixel both live
// behind this gate now, see src/lib/consent.ts.
initConsent();

// Snapshot the LANDING url's utm_* params + external referrer into
// sessionStorage, so a signup three routes later can still say where it came
// from. Must run here, at module scope, before BrowserRouter mounts and the
// first <Navigate>/ScrollToTop can rewrite the URL. Not consent-gated — see
// the consent section of src/lib/signupAttribution.ts, which flags the open
// question rather than assuming an answer.
captureAttribution();

// Content pages — lazy loaded
const Careers = lazy(() => import('./pages/Careers'));
const Pricing = lazy(() => import('./pages/Pricing'));
const ExerciseLibrary = lazy(() => import('./pages/ExerciseLibrary'));
const ExerciseDetail = lazy(() => import('./pages/ExerciseDetail'));
const ProgramLibrary = lazy(() => import('./pages/ProgramLibrary'));
const ProgramDetail = lazy(() => import('./pages/ProgramDetail'));
const BestWorkouts = lazy(() => import('./pages/BestWorkouts'));
const Blog = lazy(() => import('./pages/Blog'));
const BlogPost = lazy(() => import('./pages/BlogPost'));
const Privacy = lazy(() => import('./pages/Privacy'));
const Terms = lazy(() => import('./pages/Terms'));
const Rules = lazy(() => import('./pages/Rules'));
const GiveawayRules = lazy(() => import('./pages/GiveawayRules'));
const RewardsRules = lazy(() => import('./pages/RewardsRules'));
const IgGiveawayRules = lazy(() => import('./pages/IgGiveawayRules'));
const DeleteAccount = lazy(() => import('./pages/DeleteAccount'));
const AuthCallback = lazy(() => import('./pages/AuthCallback'));
const AuthConfirm = lazy(() => import('./pages/AuthConfirm'));
const CashChallenge = lazy(() => import('./pages/CashChallenge'));
const GetApp = lazy(() => import('./pages/GetApp'));
const Founder = lazy(() => import('./pages/Founder'));
const Blueprint = lazy(() => import('./pages/Blueprint'));
const Affiliate = lazy(() => import('./pages/Affiliate'));
const AffiliateApply = lazy(() => import('./pages/AffiliateApply'));
const AffiliateApplySent = lazy(() => import('./pages/AffiliateApplySent'));
const Unsubscribed = lazy(() => import('./pages/Unsubscribed'));
const Offer = lazy(() => import('./pages/Offer'));
const Press = lazy(() => import('./pages/Press'));
const PressSent = lazy(() => import('./pages/PressSent'));
const WhatsApp = lazy(() => import('./pages/WhatsApp'));
const SharedRoutine = lazy(() => import('./pages/SharedRoutine'));

// Site-relaunch pages
const CashChallenges = lazy(() => import('./pages/CashChallenges'));
const Earn = lazy(() => import('./pages/Earn'));
const Rewards = lazy(() => import('./pages/Rewards'));
const Shop = lazy(() => import('./pages/Shop'));
const ShopProduct = lazy(() => import('./pages/ShopProduct'));
const ShopCheckout = lazy(() => import('./pages/ShopCheckout'));
const ShopOrders = lazy(() => import('./pages/ShopOrders'));
const ShopTerms = lazy(() => import('./pages/ShopTerms'));
const GiveawayPage = lazy(() => import('./pages/Giveaway'));
const Features = lazy(() => import('./pages/Features'));
const FindPlan = lazy(() => import('./pages/FindPlan'));
const Faq = lazy(() => import('./pages/Faq'));
const ChallengeFunnel = lazy(() => import('./pages/ChallengeFunnel'));
const JoinFunnel = lazy(() => import('./pages/JoinFunnel'));

// Admin area — lazy, never loads for public visitors, not linked from public pages.
const AdminLayout = lazy(() => import('./pages/admin/AdminLayout'));

const darkFallback = <div style={{ background: '#080808', height: '100vh' }} />;

export default function App() {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <CursorFollower />
      <ConsentBanner />
      <OfferExitPopup />
      <TapToPlayVideos />
      <FoundingCheckoutProvider>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/careers" element={<Suspense fallback={darkFallback}><Careers /></Suspense>} />

        {/* ── Site relaunch ─────────────────────────────────────────────────
            "Pricing" is now "Membership", "Money Challenges" is now "Cash
            Challenges", and "Affiliate" is now "Creator Program". The old
            paths stay alive as redirects — .htaccess is a pure SPA fallback
            with no route rewrites, so redirects have to live here, and the
            handoff's "complement, never destroy" rule means no URL 404s. */}
        <Route path="/membership" element={<Suspense fallback={darkFallback}><Pricing /></Suspense>} />
        <Route path="/pricing" element={<Navigate to="/membership" replace />} />

        <Route path="/cash-challenges" element={<Suspense fallback={darkFallback}><CashChallenges /></Suspense>} />
        <Route path="/cash-challenges/:tier" element={<Suspense fallback={darkFallback}><ChallengeFunnel /></Suspense>} />
        <Route path="/money-challenges" element={<Navigate to="/cash-challenges" replace />} />
        {/*
          /rewards is the App Store in-app event's deep link. On a device with
          the app it never reaches React at all — the association file claims
          the path and iOS opens the Rewards tab, where the cash challenge
          lives. This route is the fallback for everyone else: the store card is
          seen mostly by people who have NOT installed yet. It used to redirect
          to /cash-challenges; it is now the rewards shop page, which links the
          cash challenge right under its hero (18 Nov 2026).
        */}
        <Route path="/rewards" element={<Suspense fallback={darkFallback}><Rewards /></Suspense>} />
        <Route path="/shop" element={SHOP_PUBLIC ? <Suspense fallback={darkFallback}><Shop /></Suspense> : <Navigate to="/" replace />} />
        <Route path="/shop/bag" element={SHOP_PUBLIC ? <Suspense fallback={darkFallback}><ShopCheckout /></Suspense> : <Navigate to="/" replace />} />
        <Route path="/shop/orders" element={SHOP_PUBLIC ? <Suspense fallback={darkFallback}><ShopOrders /></Suspense> : <Navigate to="/" replace />} />
        <Route path="/shop/:slug" element={SHOP_PUBLIC ? <Suspense fallback={darkFallback}><ShopProduct /></Suspense> : <Navigate to="/" replace />} />
        <Route path="/earn" element={<Suspense fallback={darkFallback}><Earn /></Suspense>} />
        <Route path="/features" element={<Suspense fallback={darkFallback}><Features /></Suspense>} />
        <Route path="/find-your-plan" element={<Suspense fallback={darkFallback}><FindPlan /></Suspense>} />
        <Route path="/faq" element={<Suspense fallback={darkFallback}><Faq /></Suspense>} />

        {/* Founding Member funnel — the single paid conversion surface. */}
        <Route path="/join" element={<Suspense fallback={darkFallback}><JoinFunnel /></Suspense>} />

        <Route path="/creator-program" element={<Suspense fallback={darkFallback}><Affiliate /></Suspense>} />
        <Route path="/creator-program/apply" element={<Suspense fallback={darkFallback}><AffiliateApply /></Suspense>} />
        <Route path="/creator-program/apply/sent" element={<Suspense fallback={darkFallback}><AffiliateApplySent /></Suspense>} />
        <Route path="/affiliate" element={<Navigate to="/creator-program" replace />} />
        <Route path="/affiliate/apply" element={<Navigate to="/creator-program/apply" replace />} />
        <Route path="/affiliate/apply/sent" element={<Navigate to="/creator-program/apply/sent" replace />} />
        {/* The waitlist-era 20-step quiz, replaced by /find-your-plan (18 Nov 2026).
            .htaccess 301s it too, for crawlers and old links. */}
        <Route path="/onboarding" element={<Navigate to="/find-your-plan" replace />} />
        <Route path="/exercises" element={<Suspense fallback={darkFallback}><ExerciseLibrary /></Suspense>} />
        <Route path="/exercises/:slug" element={<Suspense fallback={darkFallback}><ExerciseDetail /></Suspense>} />
        <Route path="/workouts" element={<Suspense fallback={darkFallback}><ProgramLibrary /></Suspense>} />
        <Route path="/workouts/:id" element={<Suspense fallback={darkFallback}><ProgramDetail /></Suspense>} />
        <Route path="/best-workouts/:facet" element={<Suspense fallback={darkFallback}><BestWorkouts /></Suspense>} />
        {/* Public shared-routine page (liboworld.com/w/{id}) — opened from app share links. */}
        <Route path="/w/:id" element={<Suspense fallback={darkFallback}><SharedRoutine /></Suspense>} />
        <Route path="/blog" element={<Suspense fallback={darkFallback}><Blog /></Suspense>} />
        <Route path="/blog/:slug" element={<Suspense fallback={darkFallback}><BlogPost /></Suspense>} />
        <Route path="/privacy" element={<Suspense fallback={darkFallback}><Privacy /></Suspense>} />
        <Route path="/terms" element={<Suspense fallback={darkFallback}><Terms /></Suspense>} />
        <Route path="/rules" element={<Suspense fallback={darkFallback}><Rules /></Suspense>} />
        {/* Public and ungated: the official rules must be readable before round 1 opens. */}
        <Route path="/giveaway-rules" element={<Suspense fallback={darkFallback}><GiveawayRules /></Suspense>} />
        {/* Public and ungated, like the giveaway rules: the rewards rules must be readable before the shop opens. */}
        <Route path="/rewards-rules" element={<Suspense fallback={darkFallback}><RewardsRules /></Suspense>} />
        <Route path="/shop-terms" element={SHOP_PUBLIC ? <Suspense fallback={darkFallback}><ShopTerms /></Suspense> : <Navigate to="/" replace />} />
        {/* Social giveaway on Instagram + TikTok, 7 to 13 Dec 2026: separate terms from /giveaway-rules. */}
        <Route path="/ig-giveaway" element={<Suspense fallback={darkFallback}><IgGiveawayRules /></Suspense>} />
        {/* Account-deletion instructions — the public link Google Play's Data
            safety form requires, reachable without the app installed. */}
        <Route path="/delete-account" element={<Suspense fallback={darkFallback}><DeleteAccount /></Suspense>} />
        <Route path="/auth/callback" element={<Suspense fallback={darkFallback}><AuthCallback /></Suspense>} />
        <Route path="/auth/confirm" element={<Suspense fallback={darkFallback}><AuthConfirm /></Suspense>} />
        {/* The old points-pack page is gone (points can't be bought). /giveaway is
            now the live membership giveaway round (18 Nov 2026). */}
        <Route path="/giveaway" element={<Suspense fallback={darkFallback}><GiveawayPage /></Suspense>} />
        <Route path="/cash-challenge" element={!FUNNEL_PAGES_ENABLED ? <Navigate to="/" replace /> : <Suspense fallback={darkFallback}><CashChallenge /></Suspense>} />
        {/* /get-app UA-routes to the App Store, but there is no listing yet — it
            would dump visitors on apps.apple.com's homepage. Send them home until
            launch; flipping LAUNCH_MODE to 'launched' restores the real endpoint. */}
        {/* /first-reps: button in the "first 5 reps" emails. With the app installed
            iOS opens the 5 reps screen directly (apple-app-site-association; Android
            from the next store build). Without the app: store by device, tagged. */}
        <Route path="/first-reps" element={<Navigate to="/get-app?ct=first_reps_email" replace />} />
        <Route path="/get-app" element={isPrelaunch() ? <Navigate to="/" replace /> : <Suspense fallback={darkFallback}><GetApp /></Suspense>} />
        {/* Founder page lives at /about (SOURCE-OF-TRUTH.md); /founder stays as
            a redirect so the URL that's been live since the v1 port never 404s. */}
        <Route path="/about" element={<Suspense fallback={darkFallback}><Founder /></Suspense>} />
        <Route path="/founder" element={<Navigate to="/about" replace />} />
        <Route path="/blueprint" element={<Suspense fallback={darkFallback}><Blueprint /></Suspense>} />
        <Route path="/whatsapp" element={<Suspense fallback={darkFallback}><WhatsApp /></Suspense>} />
        <Route path="/press" element={<Suspense fallback={darkFallback}><Press /></Suspense>} />
        <Route path="/press/sent" element={<Suspense fallback={darkFallback}><PressSent /></Suspense>} />
        <Route path="/offer" element={<Suspense fallback={darkFallback}><Offer /></Suspense>} />
        <Route path="/unsubscribed" element={<Suspense fallback={darkFallback}><Unsubscribed /></Suspense>} />
        <Route path="/admin/*" element={<Suspense fallback={darkFallback}><AdminLayout /></Suspense>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </FoundingCheckoutProvider>
    </BrowserRouter>
  );
}
