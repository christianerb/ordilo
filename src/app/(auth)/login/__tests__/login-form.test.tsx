import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LoginForm } from "../login-form";
import { resetFirstTouchForTests } from "@/lib/analytics/first-touch";

const {
  signInWithOtp,
  verifyOtp,
  recordProductEvent,
  getPostAuthDestination,
} = vi.hoisted(() => ({
  signInWithOtp: vi.fn(),
  verifyOtp: vi.fn(),
  recordProductEvent: vi.fn(),
  getPostAuthDestination: vi.fn(),
}));

vi.mock("@/lib/supabase/client", () => ({
  createClient: vi.fn(() => ({
    auth: { signInWithOtp, verifyOtp },
  })),
}));

vi.mock("@/lib/analytics/product-events", () => ({
  recordProductEvent,
}));

vi.mock("@/lib/auth/routing", () => ({
  getPostAuthDestination,
}));

describe("LoginForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetFirstTouchForTests();
    window.sessionStorage.clear();
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({ matches: false })),
    );
    signInWithOtp.mockResolvedValue({ error: null });
    verifyOtp.mockResolvedValue({ error: null });
    recordProductEvent.mockResolvedValue(undefined);
    getPostAuthDestination.mockResolvedValue({
      destination: "/onboarding",
      isFirstTime: true,
    });
  });

  it("continues the WhatsApp entry without the scanner introduction", async () => {
    render(<LoginForm whatsapp />);
    expect(screen.getByText("Ordilo mit WhatsApp verbinden")).toBeDefined();
    expect(screen.queryByText("Ohne eigenen Brief ausprobieren")).toBeNull();
    fireEvent.change(screen.getByLabelText("E-Mail-Adresse"), {
      target: { value: "familie@example.com" },
    });
    fireEvent.submit(screen.getByRole("button", { name: /loslegen/i }).closest("form")!);
    await screen.findByLabelText("Ziffer 1 des Anmelde-Codes");
    expect(signInWithOtp.mock.calls[0][0].options.emailRedirectTo).toBe(
      `${window.location.origin}/auth/callback?whatsapp=1`,
    );
  });

  it.each([
    ["24f17305-df8c-4501-be4c-559aca7f42bb", "?doc=24f17305-df8c-4501-be4c-559aca7f42bb"],
    ["https://example.org", ""],
    ["24f17305-df8c-4501-be4c-559aca7f42bb&whatsapp=1", ""],
  ])("returns only to a document identified by a UUID (%s)", async (doc, query) => {
    render(<LoginForm doc={doc} />);
    fireEvent.change(screen.getByLabelText("E-Mail-Adresse"), {
      target: { value: "familie@example.com" },
    });
    fireEvent.submit(screen.getByRole("button", { name: /loslegen/i }).closest("form")!);
    await screen.findByLabelText("Ziffer 1 des Anmelde-Codes");
    expect(signInWithOtp.mock.calls[0][0].options.emailRedirectTo).toBe(
      window.location.origin + "/auth/callback" + query,
    );
  });

  it("sends a code with the same-site auth callback", async () => {
    render(<LoginForm />);

    fireEvent.change(screen.getByLabelText("E-Mail-Adresse"), {
      target: { value: "  Familie@Example.com  " },
    });
    fireEvent.submit(
      screen.getByRole("button", { name: /loslegen/i }).closest("form")!,
    );

    await screen.findByLabelText("Ziffer 1 des Anmelde-Codes");

    expect(signInWithOtp).toHaveBeenCalledWith({
      email: "familie@example.com",
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
        data: { signup_attribution: { landing: "/" } },
      },
    });
    expect(screen.getByTestId("sent-email").textContent).toBe(
      "familie@example.com",
    );
    expect(screen.getByTestId("resend-button").textContent).toContain("(60s)");
  });

  it("hands the carried first touch to the signup as metadata", async () => {
    window.history.pushState(
      {},
      "",
      "/login?utm_source=newsletter&utm_medium=email&ref=google.com&lp=/ratgeber/kindergeld",
    );
    try {
      render(<LoginForm />);
      fireEvent.change(screen.getByLabelText("E-Mail-Adresse"), {
        target: { value: "familie@example.com" },
      });
      fireEvent.submit(
        screen.getByRole("button", { name: /loslegen/i }).closest("form")!,
      );
      await screen.findByLabelText("Ziffer 1 des Anmelde-Codes");

      expect(signInWithOtp.mock.calls[0][0].options.data).toEqual({
        signup_attribution: {
          source: "newsletter",
          medium: "email",
          referrer: "google.com",
          landing: "/ratgeber/kindergeld",
        },
      });
    } finally {
      window.history.pushState({}, "", "/");
    }
  });

  it("does not generate two codes for duplicate form submissions", async () => {
    signInWithOtp.mockReturnValue(new Promise(() => {}));
    render(<LoginForm />);

    fireEvent.change(screen.getByLabelText("E-Mail-Adresse"), {
      target: { value: "familie@example.com" },
    });
    const form = screen.getByRole("button", { name: /loslegen/i }).closest("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);

    expect(signInWithOtp).toHaveBeenCalledTimes(1);
  });

  it("verifies the six-digit code for the requested email", async () => {
    verifyOtp.mockResolvedValue({ error: new Error("invalid token") });
    render(<LoginForm />);

    fireEvent.change(screen.getByLabelText("E-Mail-Adresse"), {
      target: { value: "familie@example.com" },
    });
    fireEvent.submit(
      screen.getByRole("button", { name: /loslegen/i }).closest("form")!,
    );
    await screen.findByLabelText("Ziffer 1 des Anmelde-Codes");

    fireEvent.change(screen.getByLabelText("Ziffer 1 des Anmelde-Codes"), {
      target: { value: "123456" },
    });
    fireEvent.submit(
      screen.getByRole("button", { name: "Anmelden" }).closest("form")!,
    );

    await waitFor(() =>
      expect(verifyOtp).toHaveBeenCalledWith({
        email: "familie@example.com",
        token: "123456",
        type: "email",
      }),
    );
    expect(
      await screen.findByText("Der Code ist nicht gültig oder abgelaufen. Bitte hol dir einen neuen."),
    ).toBeDefined();
  });

  it("records onboarding start after successful code verification", async () => {
    verifyOtp.mockResolvedValue({
      data: { user: { id: "user-1" } },
      error: null,
    });
    render(<LoginForm />);

    fireEvent.change(screen.getByLabelText("E-Mail-Adresse"), {
      target: { value: "familie@example.com" },
    });
    fireEvent.submit(
      screen.getByRole("button", { name: /loslegen/i }).closest("form")!,
    );
    await screen.findByLabelText("Ziffer 1 des Anmelde-Codes");

    fireEvent.change(screen.getByLabelText("Ziffer 1 des Anmelde-Codes"), {
      target: { value: "123456" },
    });
    fireEvent.submit(
      screen.getByRole("button", { name: "Anmelden" }).closest("form")!,
    );

    await waitFor(() => {
      expect(recordProductEvent).toHaveBeenCalledWith(
        expect.anything(),
        {
          userId: "user-1",
          eventName: "onboarding_started",
        },
      );
    });
  });

  it("does not record onboarding start for a returning family", async () => {
    verifyOtp.mockResolvedValue({
      data: { user: { id: "user-1" } },
      error: null,
    });
    getPostAuthDestination.mockResolvedValue({
      destination: "/home",
      isFirstTime: false,
    });
    render(<LoginForm />);

    fireEvent.change(screen.getByLabelText("E-Mail-Adresse"), {
      target: { value: "familie@example.com" },
    });
    fireEvent.submit(
      screen.getByRole("button", { name: /loslegen/i }).closest("form")!,
    );
    await screen.findByLabelText("Ziffer 1 des Anmelde-Codes");

    fireEvent.change(screen.getByLabelText("Ziffer 1 des Anmelde-Codes"), {
      target: { value: "123456" },
    });
    fireEvent.submit(
      screen.getByRole("button", { name: "Anmelden" }).closest("form")!,
    );

    await waitFor(() => expect(verifyOtp).toHaveBeenCalled());
    expect(recordProductEvent).not.toHaveBeenCalled();
  });

  it("opens webmail in the same context on mobile so the mail app can take over", async () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({ matches: true })),
    );
    render(<LoginForm />);

    fireEvent.change(screen.getByLabelText("E-Mail-Adresse"), {
      target: { value: "familie@gmail.com" },
    });
    fireEvent.submit(
      screen.getByRole("button", { name: /loslegen/i }).closest("form")!,
    );

    const webmailButton = await screen.findByTestId("open-webmail-button");
    expect(webmailButton).not.toHaveAttribute("target");
    expect(
      screen.getByText("Danach hier den Code eingeben."),
    ).toBeInTheDocument();
  });

  it("restores the code-entry screen after returning from the inbox", async () => {
    window.sessionStorage.setItem(
      "ordilo-pending-login-v1",
      JSON.stringify({ email: "familie@gmail.com", sentAt: Date.now() }),
    );

    render(<LoginForm />);

    expect(await screen.findByTestId("sent-email")).toHaveTextContent(
      "familie@gmail.com",
    );
    expect(screen.getByLabelText("Ziffer 1 des Anmelde-Codes")).toBeInTheDocument();
    expect(screen.getByTestId("resend-button")).toHaveTextContent("(60s)");
  });
});
