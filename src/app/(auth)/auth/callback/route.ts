import { documentLink } from "@/lib/auth/document-link";
import { after, NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getPostAuthDestination } from "@/lib/auth/routing";
import { INVITE_COOKIE } from "@/lib/invite";
import { recordProductEvent } from "@/lib/analytics/product-events";
import { deliverInviteNotification } from "@/lib/invite-notification-delivery";
import { deliverSignupNotification } from "@/lib/signup-notification-delivery";

/**
 * Magic link callback route.
 *
 * Supabase redirects the user here with `?code=...` after they click the
 * magic link in the email. This route exchanges the PKCE code for a
 * session via @supabase/ssr (setting auth cookies), then redirects to the
 * post-auth destination:
 *
 * - Invited user (`ordilo_invite` cookie set on /invite/[token]) → the
 *   invite is accepted right here and they land on `/home`, already part
 *   of the family. Accounts with an existing family return to the invite
 *   page for an explicit, informed merge decision.
 * - First-time user (no `families` row) → `/onboarding`
 * - Returning user (has `families` row) → `/home`
 *
 * Expired, already-used, or malformed magic links redirect to the
 * auth-error page with a German message. No access/refresh tokens are
 * left in the URL — they are stored in cookies only.
 */
export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");

  // Malformed callback — no code present.
  if (!code || code.trim() === "") {
    return NextResponse.redirect(buildErrorUrl(requestUrl));
  }

  const supabase = await createClient();

  // Exchange the PKCE code for a session. This sets the auth cookies.
  const { data: authData, error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    // Expired, already-used, or otherwise invalid code.
    return NextResponse.redirect(buildErrorUrl(requestUrl));
  }

  // Invite flow: if the sign-in started on /invite/[token], accept the
  // invite now that the session exists. On success the user goes straight
  // to /home as a family member. Any non-success goes back to the invite
  // page, which can explain expiry, existing membership, or an available
  // merge without silently changing data.
  const inviteToken = request.cookies.get(INVITE_COOKIE)?.value;
  let joinedViaInvite = false;
  let inviteNeedsDecision = false;
  if (inviteToken && /^[a-f0-9]{16,64}$/i.test(inviteToken)) {
    const { data } = await supabase.rpc("accept_family_invite", {
      p_token: inviteToken,
    });
    const status = (data as { status?: string } | null)?.status;
    const notificationId = (data as { notification_id?: string } | null)
      ?.notification_id;
    joinedViaInvite = status === "joined";
    if (joinedViaInvite && notificationId && authData.user) {
      // Failure is deliberately non-blocking: the membership transaction is
      // already complete and the unclaimed record remains safe to retry.
      after(async () => {
        await deliverInviteNotification(
          notificationId,
          authData.user.id,
          process.env.APP_BASE_URL ?? requestUrl.origin,
        );
      });
    }
    inviteNeedsDecision = !joinedViaInvite;
  }

  // Session established — determine first-time vs returning user. A fresh
  // join heads to the welcome flow (celebration + product intro); the
  // middleware forwards members who already acknowledged it to /home.
  const { destination, isFirstTime } = joinedViaInvite
    ? { destination: "/willkommen" as const, isFirstTime: false }
    : inviteNeedsDecision && inviteToken
      ? { destination: `/invite/${inviteToken}`, isFirstTime: false }
      : await getPostAuthDestination(supabase);

  if (isFirstTime && authData.user) {
    await recordProductEvent(supabase, {
      platform: "web",
      userId: authData.user.id,
      eventName: "onboarding_started",
    });
  }
  if (authData.user) {
    const signedInUser = authData.user;
    after(async () => {
      await deliverSignupNotification(signedInUser.id);
    });
  }

  const destinationUrl = new URL(requestUrl);
  destinationUrl.pathname = destination;
  destinationUrl.search = "";
  const doc = documentLink(requestUrl.searchParams.get("doc"));
  if (!inviteToken && requestUrl.searchParams.get("whatsapp") === "1") {
    destinationUrl.pathname = isFirstTime ? "/onboarding" : "/familie/einstellungen";
    destinationUrl.search = "?whatsapp=1";
  } else if (!inviteToken && destination === "/home" && doc) {
    destinationUrl.pathname = "/dokumente";
    destinationUrl.search = doc.query;
  }

  const response = NextResponse.redirect(destinationUrl);
  if (inviteToken) {
    // One round trip is all the cookie is for — clear it either way.
    response.cookies.delete(INVITE_COOKIE);
  }
  return response;
}

function buildErrorUrl(requestUrl: URL): URL {
  const errorUrl = new URL(requestUrl);
  errorUrl.pathname = "/auth/auth-error";
  errorUrl.search = "";
  return errorUrl;
}
