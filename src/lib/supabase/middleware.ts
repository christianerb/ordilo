import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/types/database";
import {
  FAMILY_ID_HEADER,
  FAMILY_NAME_HEADER,
  USER_EMAIL_HEADER,
} from "@/lib/supabase/family-context";
import {
  isOnboardingComplete,
  needsWelcomeIntro,
  resolveUserFamily,
} from "@/lib/supabase/resolve-user-family";

/**
 * Refresh the Supabase auth session on every matched request and protect
 * authenticated routes.
 *
 * - Calls `supabase.auth.getClaims()` which verifies the access token
 *   LOCALLY (WebCrypto signature check against the project's JWKS, cached
 *   process-wide) instead of round-tripping to the Auth server on every
 *   request. When the token is (about to be) expired it refreshes the
 *   session first and writes the updated cookies back to the response —
 *   the same cookie behavior `getUser()` had. For projects on symmetric
 *   signing keys it transparently falls back to a server call.
 * - Redirects unauthenticated visitors trying to reach a protected `(app)`
 *   route to `/login`.
 * - Blocks authenticated users who haven't completed onboarding from
 *   accessing app routes (redirects them to `/onboarding`).
 * - Redirects authenticated users who HAVE completed onboarding away from
 *   `/onboarding` to `/home`.
 *
 * Security note: local verification trusts a cryptographically valid
 * token until its expiry (≤ 1h), so a revoked session is not detected
 * until then. That is the Supabase-recommended trade-off for routing
 * decisions — data access itself stays enforced by Postgres RLS on the
 * same JWT, which is unaffected by this change.
 *
 * Returns the modified `NextResponse` so that the refreshed cookies
 * propagate to the browser.
 */
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  // Pages may read the verified family from request headers (set below) to
  // skip re-running this middleware's families query. Never trust incoming
  // values — a client could spoof them to impersonate another family
  // context. Strip them unconditionally BEFORE the first
  // NextResponse.next() call, which snapshots the request headers.
  request.headers.delete(FAMILY_ID_HEADER);
  request.headers.delete(FAMILY_NAME_HEADER);
  request.headers.delete(USER_EMAIL_HEADER);

  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // Do not run logic between `createServerClient` and `getClaims`.
  // A simple mistake can make it very hard to debug auth issues.
  const { data: claimsData } = await supabase.auth.getClaims();
  // The middleware only needs to know WHETHER a verified session exists
  // (routing) plus the email for the layout header. The claims carry both
  // — no user object round-trip required.
  const claims = claimsData?.claims ?? null;
  const user =
    claims?.sub != null
      ? {
          id: claims.sub,
          email: typeof claims.email === "string" ? claims.email : undefined,
        }
      : null;

  // Route classification
  const appPaths = ["/home", "/dokumente", "/suche", "/familie", "/aufgaben", "/sammlungen"];
  const protectedPaths = [...appPaths, "/onboarding", "/willkommen"];
  const pathname = request.nextUrl.pathname;
  const isProtected = protectedPaths.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
  const isAppRoute = appPaths.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
  const isOnboarding = pathname === "/onboarding" || pathname.startsWith("/onboarding/");
  const isWelcome = pathname === "/willkommen" || pathname.startsWith("/willkommen/");

  // The landing page is static, so signed-in visitors are sent into the
  // app here. /home's own guard below routes them on to onboarding or the
  // welcome intro when needed.
  if (user && pathname === "/" && request.method === "GET") {
    const url = request.nextUrl.clone();
    url.pathname = "/home";
    url.search = "";
    return redirectWithCookies(url, supabaseResponse);
  }

  // Unauthenticated → redirect to /login
  if (!user && isProtected) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("redirected", "true");
    return NextResponse.redirect(url);
  }

  // Authenticated → check onboarding status for full page navigations only.
  // POST requests are Next.js server actions and must NOT be redirected.
  // RSC requests (SPA navigations) are also skipped — the onboarding check
  // only needs to run on initial page loads. SPA navigations within the app
  // are safe because the user already passed the onboarding gate on the
  // initial load. This saves a Supabase query on every tab switch.
  const isRscRequest = request.headers.get("RSC") === "1";
  if (
    user
    && request.method === "GET"
    && !isRscRequest
    && (isAppRoute || isOnboarding || isWelcome)
  ) {
    // Onboarding status is determined by a DURABLE marker
    // (families.onboarding_completed_at) rather than raw member count.
    // This distinguishes "onboarding completed" from "has members":
    //   - A user who completed onboarding but later removed ALL members
    //     still has onboarding_completed_at set → allowed to access /familie
    //     (shows the zero-member empty state, VAL-ONBOARD-026/VAL-FAMILY-004).
    //   - A user who created a family but never completed onboarding has
    //     onboarding_completed_at NULL → kept in /onboarding (mid-onboarding
    //     bypass stays closed).
    //   - A user with no family at all → redirected to /onboarding to start.
    //
    // Resolve the family with the SAME deterministic rule the server
    // actions write to (owned first, then oldest membership). An
    // arbitrary limit(1) pick here would DISPLAY one family while
    // mutations land in another for multi-membership accounts.
    const { data: family, error: familyError } = await resolveUserFamily(
      supabase,
      user.id,
    );

    // On query error: fail safe — let the request pass through so the page
    // can surface a German error state. Redirecting to /onboarding on a
    // transient failure would misroute the user (e.g. an onboarded user
    // bounced back to onboarding because the DB was briefly unreachable).
    if (familyError) {
      return supabaseResponse;
    }

    if (family) {
      // Hand the verified family to the page render so it can skip its own
      // identical families query (one less Supabase round-trip per full
      // page load). NextResponse.next() snapshots request headers at
      // construction time — and the last construction happened during
      // getUser()'s cookie refresh — so the pass-through response must be
      // rebuilt now, preserving any refreshed auth cookies.
      request.headers.set(FAMILY_ID_HEADER, family.id);
      request.headers.set(FAMILY_NAME_HEADER, encodeURIComponent(family.name));
      // The layout builds the sidebar profile from these headers — the
      // email comes from the already-resolved user, saving an auth
      // round-trip per full page load.
      request.headers.set(USER_EMAIL_HEADER, encodeURIComponent(user.email ?? ""));
      supabaseResponse = rebuildWithRequestHeaders(request, supabaseResponse);
    }

    // No family (null) → not complete (user needs to start onboarding).
    // Owned family with completed_at NULL → not complete (mid-onboarding).
    // JOINED family → complete: an invitee has nothing to set up, and the
    // marker they would be judged by belongs to the creator's run.
    const onboardingComplete = isOnboardingComplete(family);
    // An invited member who has not acknowledged the welcome intro yet.
    // Owners never qualify — they met Ordilo while setting the family up.
    const introPending = needsWelcomeIntro(family);

    if (!onboardingComplete && isAppRoute) {
      // Not onboarded: redirect ALL app routes → /onboarding. This covers
      // both "no family" (user hasn't started) and "family exists but
      // completed_at is NULL" (mid-onboarding). The onboarding page
      // detects the state and resumes at the appropriate step.
      const url = request.nextUrl.clone();
      url.pathname = "/onboarding";
      url.search = pathname === "/familie/einstellungen" && request.nextUrl.searchParams.get("whatsapp") === "1" ? "?whatsapp=1" : "";
      return redirectWithCookies(url, supabaseResponse);
    }

    if (onboardingComplete && isOnboarding) {
      // Onboarding complete: leave /onboarding — via the intro when one is
      // still pending, so an invitee is not bounced twice.
      const url = request.nextUrl.clone();
      url.pathname = introPending ? "/willkommen" : "/home";
      url.search = "";
      return redirectWithCookies(url, supabaseResponse);
    }

    if (introPending && isAppRoute) {
      // Fresh invitee: show the intro before the app. Both join paths lead
      // here — the invite page's own redirect and the magic-link callback.
      const url = request.nextUrl.clone();
      url.pathname = "/willkommen";
      url.search = "";
      return redirectWithCookies(url, supabaseResponse);
    }

    if (!introPending && isWelcome) {
      // Already acknowledged (or an owner who typed the URL) → nothing to
      // show. This is also the redirect the intro's own "Los geht's" relies
      // on after the marker is written.
      const url = request.nextUrl.clone();
      url.pathname = "/home";
      url.search = "";
      return redirectWithCookies(url, supabaseResponse);
    }
  }

  return supabaseResponse;
}

/**
 * Rebuild the pass-through response so it picks up request headers that
 * were set after the last NextResponse.next() call (which snapshots the
 * request headers at construction time). All refreshed auth cookies are
 * copied over with their FULL attributes — same rules as
 * redirectWithCookies.
 */
function rebuildWithRequestHeaders(
  request: NextRequest,
  supabaseResponse: NextResponse,
): NextResponse {
  const rebuilt = NextResponse.next({ request });
  supabaseResponse.cookies.getAll().forEach((cookie) => {
    const { name, value, ...options } = cookie;
    rebuilt.cookies.set(name, value, options);
  });
  return rebuilt;
}

/**
 * Create a redirect response that preserves the refreshed auth cookies
 * from the supabase response. This ensures the session cookies are
 * propagated even when we redirect instead of returning supabaseResponse
 * directly.
 *
 * IMPORTANT: All cookie attributes (httpOnly, secure, sameSite, path,
 * expiry/max-age) are preserved from the original response cookies.
 * Copying only { name, value } would drop security-critical attributes
 * (e.g. httpOnly, secure) and break session persistence across redirects.
 */
function redirectWithCookies(url: URL, supabaseResponse: NextResponse): NextResponse {
  const redirectResponse = NextResponse.redirect(url);
  // Copy all cookies with their FULL attributes — not just name/value.
  // Destructuring separates name/value from the rest of the cookie options
  // (path, domain, sameSite, secure, httpOnly, expires, maxAge) so they
  // are passed through to the redirect response intact.
  supabaseResponse.cookies.getAll().forEach((cookie) => {
    const { name, value, ...options } = cookie;
    redirectResponse.cookies.set(name, value, options);
  });
  return redirectResponse;
}
