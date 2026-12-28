import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LIVE_PROGRESS_TAG } from "@ordilo/chat-contract";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  membershipMaybeSingle: vi.fn(),
  hasAccess: vi.fn(),
  isPreview: vi.fn(),
  reserve: vi.fn(),
  release: vi.fn(),
  sentryMessage: vi.fn(),
  sentryException: vi.fn(),
  recordLiveStarted: vi.fn(),
  after: vi.fn(),
  enforceLimit: vi.fn(),
}));

vi.mock("next/server", () => ({
  after: (...args: unknown[]) => mocks.after(...args),
}));

vi.mock("@/lib/auth/require-user", () => ({
  requireUser: () => mocks.requireUser(),
}));

vi.mock("@/lib/analytics/api-usage", () => ({
  attributeUsageUser: vi.fn(),
  recordLiveConversationStarted: (...args: unknown[]) =>
    mocks.recordLiveStarted(...args),
}));

vi.mock("@/lib/billing/live-conversation", () => ({
  hasLiveConversationAccess: (...args: unknown[]) => mocks.hasAccess(...args),
  isLiveConversationPreview: () => mocks.isPreview(),
  LIVE_CONVERSATION_MAX_DURATION_MS: 300_000,
}));

vi.mock("@/lib/billing/quota", () => ({
  reserveMonthlyUsage: (...args: unknown[]) => mocks.reserve(...args),
  releaseMonthlyUsage: (...args: unknown[]) => mocks.release(...args),
}));

vi.mock("@/lib/ai/consent", () => ({
  refuseWithoutAiConsent: vi.fn(async () => null),
}));

vi.mock("@/lib/realtime/live-session-control", () => ({
  enforceLiveSessionLimit: (...args: unknown[]) =>
    mocks.enforceLimit(...args),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: mocks.membershipMaybeSingle,
          })),
        })),
      })),
    })),
  }),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createClient: () => ({
    from: () => ({ insert: vi.fn().mockResolvedValue({ error: null }) }),
  }),
}));

vi.mock("@sentry/nextjs", () => ({
  captureMessage: (...args: unknown[]) => mocks.sentryMessage(...args),
  captureException: (...args: unknown[]) => mocks.sentryException(...args),
}));

import { POST } from "../route";

const fetchMock = vi.fn();
const familyId = "10000000-0000-4000-a000-000000000001";
const operationId = "20000000-0000-4000-a000-000000000002";

function request(): Request {
  return new Request("https://ordilo.test/api/realtime/live/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      family_id: familyId,
      operation_id: operationId,
      sdp: "v=0\r\n",
    }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("OPENAI_API_KEY", "test-key");
  mocks.requireUser.mockResolvedValue({
    user: { id: "user-1" },
    status: null,
    json: null,
  });
  mocks.membershipMaybeSingle.mockResolvedValue({
    data: { family_id: familyId },
    error: null,
  });
  mocks.hasAccess.mockResolvedValue(true);
  mocks.isPreview.mockReturnValue(false);
  mocks.reserve.mockResolvedValue({
    allowed: true,
    duplicate: false,
    plan: "plus",
    metric: "live_conversation",
    used: 1,
    limit: 10,
    period_start: "2026-09-01",
    period_end: "2026-10-01",
  });
  mocks.release.mockResolvedValue(true);
  mocks.recordLiveStarted.mockResolvedValue(undefined);
  mocks.enforceLimit.mockResolvedValue(undefined);
  fetchMock.mockResolvedValue(
    new Response(
      JSON.stringify({
        session: { id: "live_test" },
        transport: { type: "webrtc", sdp: "v=0\r\nanswer" },
      }),
      { status: 201, headers: { "Content-Type": "application/json" } },
    ),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("POST /api/realtime/live/session", () => {
  it("rejects free families before reserving usage or calling OpenAI", async () => {
    mocks.hasAccess.mockResolvedValue(false);

    const response = await POST(request());

    expect(response.status).toBe(402);
    expect(await response.json()).toMatchObject({ code: "PREMIUM_REQUIRED" });
    expect(mocks.reserve).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects a family that has used all monthly live sessions", async () => {
    mocks.reserve.mockResolvedValue({
      allowed: false,
      duplicate: false,
      plan: "plus",
      metric: "live_conversation",
      used: 10,
      limit: 10,
      period_start: "2026-09-01",
      period_end: "2026-10-01",
    });

    const response = await POST(request());

    expect(response.status).toBe(429);
    expect(await response.json()).toMatchObject({
      code: "MONTHLY_LIVE_QUOTA_EXCEEDED",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("creates a five-minute GPT Live WebRTC session for Premium", async () => {
    const response = await POST(request());
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body).toMatchObject({
      session_id: "live_test",
      sdp: "v=0\r\nanswer",
      max_duration_ms: 300_000,
      model: "gpt-live-1",
      operation_id: operationId,
    });
    expect(mocks.reserve).toHaveBeenCalledWith({
      familyId,
      metric: "live_conversation",
      operationKey: operationId,
    });

    const openAiRequest = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(openAiRequest.session.model).toBe("gpt-live-1");
    expect(openAiRequest.session.delegation).toEqual({ type: "client" });
    // The wait is acknowledged in a few varied words, never by restating
    // the question, and tagged progress is spoken without its tag.
    const instructions: string = openAiRequest.session.instructions;
    expect(instructions).toContain("nur ein bis drei Wörter");
    expect(instructions).toContain("Wiederhole die Frage nicht");
    expect(instructions).toContain("Nimm nie zweimal hintereinander dieselben Worte.");
    expect(instructions).toContain(
      `Beginnt eine Nachricht vom Backend mit „${LIVE_PROGRESS_TAG}“`,
    );
    // The app sends these sentences in German only.
    expect(instructions).toContain("in der aktuellen Gesprächssprache: auf Deutsch wortgleich, sonst sinngemäß übersetzt");
    expect(instructions).toContain("Lies die Markierung nie vor.");
    expect(instructions).not.toContain("in deinen Worten wiederholt");
    expect(instructions).not.toContain("Bleib nie stumm");
    expect(openAiRequest.transport).toEqual({
      type: "webrtc",
      sdp: "v=0\r\n",
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.openai.com/v1/live/sessions",
      expect.any(Object),
    );
    expect(mocks.recordLiveStarted).toHaveBeenCalledWith({
      operationId,
      userId: "user-1",
      providerRequestId: null,
    });
    expect(mocks.after).toHaveBeenCalledOnce();
  });

  it("lets local preview sessions skip the free plan's zero quota", async () => {
    mocks.isPreview.mockReturnValue(true);

    const response = await POST(request());

    expect(response.status).toBe(201);
    expect(mocks.reserve).not.toHaveBeenCalled();
    expect(mocks.recordLiveStarted).toHaveBeenCalled();
  });

  it("registers a server-owned hangup and setup-disconnect cleanup", async () => {
    const liveRequest = request();

    const response = await POST(liveRequest);
    expect(response.status).toBe(201);
    const backgroundWork = mocks.after.mock.calls[0]?.[0] as
      | (() => Promise<void>)
      | undefined;
    expect(backgroundWork).toBeTypeOf("function");

    await backgroundWork?.();

    expect(mocks.enforceLimit).toHaveBeenCalledWith({
      apiKey: "test-key",
      operationId,
      requestSignal: liveRequest.signal,
      sessionId: "live_test",
      userId: "user-1",
      onSetupCancelled: expect.any(Function),
    });
    const cleanup = mocks.enforceLimit.mock.calls[0]?.[0]
      .onSetupCancelled as () => Promise<void>;
    await cleanup();
    expect(mocks.release).toHaveBeenCalledWith({
      familyId,
      metric: "live_conversation",
      operationKey: operationId,
    });
  });

  it("releases the monthly reservation when OpenAI refuses the session", async () => {
    fetchMock.mockResolvedValue(new Response("unavailable", { status: 503 }));

    const response = await POST(request());

    expect(response.status).toBe(502);
    expect(mocks.release).toHaveBeenCalledWith({
      familyId,
      metric: "live_conversation",
      operationKey: operationId,
    });
  });
});
