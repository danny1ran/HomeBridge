import { StartPage } from "./start-page";
import React, { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { useEffect, useRef } from "react";
import { AuthProvider, Protected, Loading, configured } from "./lib";
import { Layout } from "./components";
import { NoticesProvider } from "./notifications";
import { ErrorBoundary } from "./error-boundary";
import { Landlords, RentalsMap } from "./v7-pages";
const PlanPage = lazy(() => import("./plan-page").then((m) => ({ default: m.PlanPage })));
const HousingPage = lazy(() => import("./features/housing/housing-page").then((m) => ({ default: m.HousingPage })));
const ScamCheckPage = lazy(() => import("./features/scam-check/scam-check-page").then((m) => ({ default: m.ScamCheckPage })));
const ScamCheckRedirect = lazy(() => import("./features/scam-check/scam-check-page").then((m) => ({ default: m.ScamCheckRedirect })));
const HousematesPage = lazy(() => import("./features/housemates/housemates-page").then((m) => ({ default: m.HousematesPage })));
import {
  Home,
  Browse,
  PropertyDetails,
  About,
  Safety,
  NotFound,
} from "./public-pages";
const AuthPage = lazy(() =>
  import("./account-pages").then((m) => ({ default: m.AuthPage })),
);
const PasswordRecoveryPage = lazy(() =>
  import("./password-recovery-page").then((m) => ({ default: m.PasswordRecoveryPage })),
);
const Dashboard = lazy(() =>
  import("./account-pages").then((m) => ({ default: m.Dashboard })),
);
const Bookings = lazy(() =>
  import("./account-pages").then((m) => ({ default: m.Bookings })),
);
const Saved = lazy(() =>
  import("./account-pages").then((m) => ({ default: m.Saved })),
);
const ProfileSettings = lazy(() =>
  import("./account-pages").then((m) => ({ default: m.ProfileSettings })),
);
const NoticesPage = lazy(() =>
  import("./notices-page").then((m) => ({ default: m.NoticesPage })),
);
const Privacy = lazy(() =>
  import("./privacy-page").then((m) => ({ default: m.Privacy })),
);
const RecordPage = lazy(() =>
  import("./record-page").then((m) => ({ default: m.RecordPage })),
);
const ReportPage = lazy(() =>
  import("./report-page").then((m) => ({ default: m.ReportPage })),
);
const ThreadPage = lazy(() =>
  import("./thread-page").then((m) => ({ default: m.ThreadPage })),
);
const Listings = lazy(() =>
  import("./landlord-pages").then((m) => ({ default: m.Listings })),
);
const PropertyForm = lazy(() =>
  import("./landlord-pages").then((m) => ({ default: m.PropertyForm })),
);
const Availability = lazy(() =>
  import("./landlord-pages").then((m) => ({ default: m.Availability })),
);
import { MessagesPage, SettingsPage, DemoFavorites } from "./workspace-pages";
import "./styles.css";
import "./motion.css";
function ScrollReset() {
  const { pathname } = useLocation();
  const previous = useRef(pathname);
  useEffect(() => {
    const titles: Record<string, string> = {
      "/": "Find your next home",
      "/browse": "Explore student homes",
      "/map": "Map of student homes",
      "/start": "Build your plan",
      "/landlords": "List your rental",
      "/about": "About us",
      "/safety": "Rental safety guide",
      "/privacy": "What RabbitNest shows about you",
      "/record": "Your record",
      "/report": "Write down what happened",
      "/login": "Log in",
      "/register": "Create your account",
      "/forgot-password": "Request a password reset",
      "/reset-password": "Set a new password",
      "/dashboard": "Your dashboard",
      "/bookings": "Appointments",
      "/saved": "Saved homes",
      // RN-STRUCTURE. The tab said "Messages" over the demo and "Messages
      // about a viewing" over the real thread below. The demo's own heading,
      // its tag and its description all now agree it is a demo.
      "/messages": "Messages demo",
      "/settings": "Settings",
      "/notifications": "Notifications",
      "/profile": "Profile settings",
      "/listings": "Your properties",
      "/listings/new": "Create a listing",
    };
    const title =
      titles[pathname] ||
      (/^\/bookings\/[^/]+\/messages$/.test(pathname)
        ? "Messages about a viewing"
        : pathname.startsWith("/properties/")
        ? "Property details"
        : pathname.endsWith("/availability")
          ? "Viewing availability"
          : /^\/u\/[a-z]+$/.test(pathname)
            ? "Your plan"
          // RN-STRUCTURE. Three real pages fell past every branch here and
          // out of the bottom as "Page not found": /u/:uni/housing,
          // /u/:uni/scam-check and /scam-check. The browser tab corrected
          // itself when the lazy chunk landed and each page set its own
          // title, which is why four rounds walked past it, but the meta
          // description below is built from this same string and nothing
          // ever rewrites it. Measured on the running app at
          // /u/mcmaster/scam-check: the tab read "Scam check · McMaster ·
          // RabbitNest" over a description that read "Page not found on
          // RabbitNest." The words below are not new: each is what the page
          // itself puts in its own PlanBand. /u/:uni/housemates was reached
          // by the old branch and titled "Your plan", which was not false,
          // only the wrong page's name; it says what the page says now.
          : /^\/u\/[a-z]+\/housing$/.test(pathname)
            ? "Housing"
          : /^\/u\/[a-z]+\/scam-check$/.test(pathname) ||
              pathname === "/scam-check"
            ? "Scam check"
          : /^\/u\/[a-z]+\/housemates$/.test(pathname)
            ? "Housemates"
          : pathname.endsWith("/edit")
            ? "Edit your listing"
            : "Page not found");
    document.title = `${title} · RabbitNest`;
    const descriptions: Record<string, string> = {
      "/": "Discover student-friendly rentals in Canada and book property viewings before you arrive with RabbitNest.",
      "/browse": "Compare Canadian student rentals on RabbitNest by city, campus, budget, and room type.",
      "/saved": "Save student rentals on RabbitNest and compare your shortlist before booking a viewing.",
      "/about": "Learn how RabbitNest helps students compare rentals near Ontario campuses and plan viewings before arriving in Canada.",
      "/bookings": "Manage upcoming and past property viewings with RabbitNest, with appointment times in your preferred time zone.",
      "/login": "Sign in to RabbitNest to manage saved student rentals and property viewings.",
      "/register": "Create your RabbitNest account to compare student rentals and plan property viewings in Canada.",
      // Corrected by round RN-SPEAK: messaging is no longer something to find
      // out about later. The two people a booking is between can write to each
      // other on that booking, in client/src/thread-page.tsx. This route is a
      // demo with scripted replies and its own banner now says where the real
      // thing is.
      "/messages": "A demo of the RabbitNest message view, with scripted replies. Real messages are attached to a viewing you have booked.",
      "/privacy": "What a landlord sees about you on RabbitNest, what you see about them, and when each of those stops.",
    };
    const description = descriptions[pathname] ?? `${title} on RabbitNest. Explore student housing and plan your next step in Canada.`;
    document.querySelector('meta[name="description"]')?.setAttribute("content", description);
    // Route changes start at the new page, without scrolling through old content.
    // In-page links and the back-to-top control use native smooth scrolling.
    window.scrollTo({ top: 0, behavior: "instant" });
    // Announce route changes to keyboard/screen-reader users, not initial load.
    if (previous.current !== pathname)
      document.getElementById("main")?.focus({ preventScroll: true });
    previous.current = pathname;
  }, [pathname]);
  return null;
}
// Pages arrive as separate files. This waits for one and catches it failing,
// and it sits inside Layout, so a page that breaks leaves the header, the
// navigation and the footer standing. The boundary is a class and the current
// path comes from a hook, so this passes one to the other: changing page
// clears the error instead of leaving every link looking broken.
function RouteErrors({ children }: { children: React.ReactNode }) {
  return (
    <ErrorBoundary pathname={useLocation().pathname}>
      <Suspense fallback={<Loading />}>{children}</Suspense>
    </ErrorBoundary>
  );
}
function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <NoticesProvider>
        <ScrollReset />
        <Layout>
          <RouteErrors>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/messages" element={<MessagesPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/browse" element={<Browse />} />
              <Route path="/start" element={<StartPage />} />
              <Route path="/u/:uni" element={<PlanPage />} />
              <Route path="/u/:uni/housing" element={<HousingPage />} />
              <Route path="/u/:uni/scam-check" element={<ScamCheckPage />} />
              <Route path="/u/:uni/housemates" element={<HousematesPage />} />
              <Route path="/scam-check" element={<ScamCheckRedirect />} />
              <Route path="/map" element={<RentalsMap />} />
              <Route path="/landlords" element={<Landlords />} />
              <Route path="/properties/:id" element={<PropertyDetails />} />
              <Route path="/about" element={<About />} />
              <Route path="/safety" element={<Safety />} />
              <Route path="/privacy" element={<Privacy />} />
              <Route path="/login" element={<AuthPage />} />
              <Route path="/register" element={<AuthPage key="register" register />} />
              <Route path="/forgot-password" element={<PasswordRecoveryPage />} />
              <Route path="/reset-password" element={<PasswordRecoveryPage reset />} />
              <Route
                path="/dashboard"
                element={
                  <Protected>
                    <Dashboard />
                  </Protected>
                }
              />
              <Route
                path="/bookings"
                element={
                  configured ? <Protected><Bookings /></Protected> : <Bookings />
                }
              />
              <Route
                path="/saved"
                element={
                  configured ? <Protected role="student"><Saved /></Protected> : <DemoFavorites />
                }
              />
              <Route
                path="/record"
                element={
                  <Protected>
                    <RecordPage />
                  </Protected>
                }
              />
              {/* Signed in, because a note nobody can read has to have
                  somebody it belongs to. Not in DashboardNav: the strip
                  already overflows its box at 375px with seven items, and an
                  eighth would make a measured defect worse. It is reached from
                  the appointment card, from /privacy and from /safety, which
                  are the three places a person is when they need it. */}
              <Route
                path="/report"
                element={
                  <Protected>
                    <ReportPage />
                  </Protected>
                }
              />
              {/* The two parties to one booking, talking about it. Signed in,
                  because a thread with one identified party is not a thread.
                  Under /bookings/:id because the booking is the whole scope:
                  there is no inbox, no contact list and no conversation that
                  is not about a viewing, which is what keeps the retention
                  gate in 013 able to reach every word of it. Not in
                  DashboardNav, for the same measured reason /report is not:
                  the strip already overflows at 375px with seven items. */}
              <Route
                path="/bookings/:id/messages"
                element={
                  <Protected>
                    <ThreadPage />
                  </Protected>
                }
              />
              <Route
                path="/notifications"
                element={
                  <Protected>
                    <NoticesPage />
                  </Protected>
                }
              />
              <Route
                path="/profile"
                element={
                  <Protected>
                    <ProfileSettings />
                  </Protected>
                }
              />
              <Route
                path="/listings"
                element={
                  <Protected role="landlord">
                    <Listings />
                  </Protected>
                }
              />
              <Route
                path="/listings/new"
                element={
                  <Protected role="landlord">
                    <PropertyForm />
                  </Protected>
                }
              />
              <Route
                path="/listings/:id/edit"
                element={
                  <Protected role="landlord">
                    <PropertyForm />
                  </Protected>
                }
              />
              <Route
                path="/listings/:id/availability"
                element={
                  <Protected role="landlord">
                    <Availability />
                  </Protected>
                }
              />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </RouteErrors>
        </Layout>
        </NoticesProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
