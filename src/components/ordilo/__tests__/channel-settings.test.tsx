import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { it, vi, expect, afterEach } from "vitest";
import { ChannelSettings } from "../channel-settings";

afterEach(() => vi.unstubAllGlobals());

it("requires explicit grants and offers revocation", async () => {
  const id = "660e8400-e29b-41d4-a716-446655440001";
  const item = { id, channel: "mcp", label: "Test", requested: ["tasks.read", "tasks.propose"] };
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json({ connections: [{ ...item, active: false, grants: [] }] }))
    .mockResolvedValueOnce(Response.json({ connections: [{ ...item, active: true, grants: ["tasks.read"] }] }))
    .mockResolvedValueOnce(Response.json({ connections: [] }));
  vi.stubGlobal("fetch", fetcher);
  render(<ChannelSettings familyId={id} />);
  fireEvent.click(screen.getByText("Verbindungen anzeigen"));
  expect(await screen.findByText("Freigeben")).toBeDisabled();
  fireEvent.click(screen.getByLabelText(/Titel, Fristen/));
  fireEvent.click(screen.getByText("Freigeben"));
  fireEvent.click(await screen.findByText("Trennen"));
  await waitFor(() => expect(screen.getByText("Du hast noch keine Verbindung.")).toBeInTheDocument());
  expect(JSON.parse(fetcher.mock.calls[1][1].body).scopes).toEqual(["tasks.read"]);
  expect(JSON.parse(fetcher.mock.calls[2][1].body).operation).toBe("revoke");
});

it("discloses that WhatsApp buttons can confirm changes", async () => {
  const id = "660e8400-e29b-41d4-a716-446655440001";
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ connections: [{
    id, channel: "whatsapp", label: "Test", requested: ["tasks.propose"], active: false, grants: [],
  }] })));
  render(<ChannelSettings familyId={id} />);
  fireEvent.click(screen.getByText("Verbindungen anzeigen"));
  expect(await screen.findByText(/direkt per Button in WhatsApp/)).toBeInTheDocument();
});

it("explains WhatsApp sharing before linking and before granting read access", async () => {
  const id = "660e8400-e29b-41d4-a716-446655440001";
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ whatsappEnabled: true, connections: [{
    id, channel: "whatsapp", label: "Test", requested: ["tasks.read"], active: false, grants: [],
  }] })));
  render(<ChannelSettings familyId={id} />);
  fireEvent.click(screen.getByText("Verbindungen anzeigen"));
  expect(await screen.findByText(/WhatsApp \(Meta\)/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Datenschutz" })).toHaveAttribute("href", "/datenschutz");
  expect(screen.getByRole("checkbox", { name: /Familienprofile, Termine und bestätigte Dokumente.*automatisch merken/ })).not.toBeChecked();
  expect(screen.getByText("Freigeben")).toBeDisabled();
  expect(screen.getByText(/Stopp/)).toBeInTheDocument();
});

it("opens the connections list from WhatsApp without requesting a code or granting access", async () => {
  const id = "660e8400-e29b-41d4-a716-446655440001";
  const request = vi.fn().mockResolvedValue(Response.json({ whatsappEnabled: true, connections: [] }));
  vi.stubGlobal("fetch", request);
  const original = window.location.href;
  try {
    window.history.replaceState(null, "", "/familie/einstellungen?whatsapp=1");
    render(<ChannelSettings familyId={id} />);
    expect(await screen.findByText("WhatsApp verbinden")).toBeEnabled();
    expect(request).toHaveBeenCalledOnce();
    expect(request).toHaveBeenCalledWith("/api/connections?familyId=" + id, { cache: "no-store" });
  } finally {
    window.history.replaceState(null, "", original);
  }
});
