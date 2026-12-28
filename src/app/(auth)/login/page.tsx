import { documentLink } from "@/lib/auth/document-link";
import { settingsPath } from "@/lib/whatsapp/week";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getPostAuthDestination } from "@/lib/auth/routing";
import { LoginForm } from "./login-form";

/**
 * Login page.
 *
 * Server component: if the visitor is already authenticated, redirect them
 * to the appropriate post-auth destination (onboarding or /home). Otherwise
 * render the magic link login form.
 */
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ whatsapp?: string; doc?: string | string[] }> }) {
  const params = await searchParams;
  const whatsapp = params.whatsapp === "1";
  const doc = !whatsapp ? documentLink(params.doc) : undefined;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    const { destination } = await getPostAuthDestination(supabase);
    redirect(whatsapp ? settingsPath : destination === "/home" && doc ? doc.path : destination);
  }

  return <LoginForm whatsapp={whatsapp} doc={typeof params.doc === "string" ? params.doc : undefined} />;
}
