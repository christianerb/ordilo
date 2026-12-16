/* global jest, describe, it, expect, beforeEach */
import React from "react";
import renderer, { act } from "react-test-renderer";
import { FirstValueExample } from "../components/first-value-example";
import { savedTarget } from "../lib/letter-plan";
import { DocumentNextStep } from "../components/document-next-step";
import { FIRST_VALUE_EXAMPLE as example } from "@ordilo/document-contract";
import { recordFirstValueEvent } from "../lib/first-value";

jest.mock("../lib/letter-plan", () => ({ savedTarget: jest.fn(async () => null) }));
jest.mock("lucide-react-native", () => ({
  Camera: "Camera", CalendarDays: "CalendarDays", Wallet: "Wallet", ClipboardList: "ClipboardList", Check: "Check",
}));
jest.mock("react-native-reanimated", () => ({
  __esModule: true, default: { View: "View", Text: "Text" }, useReducedMotion: () => false,
}));
jest.mock("../theme/motion", () => ({
  planItemEntering: jest.fn(), listLayout: jest.fn(), stateEntering: () => ({ delay: jest.fn() }),
}));
jest.mock("../lib/feedback", () => ({ select: jest.fn() }));
const mockReplace = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ replace: mockReplace }) }));
jest.mock("../components/ui", () => ({ OrdiloButton: "OrdiloButton" }));
jest.mock("../lib/family-context", () => ({ useFamily: () => ({ family: { id: "family-1" } }) }));
jest.mock("../lib/first-value", () => ({ recordFirstValueEvent: jest.fn() }));

beforeEach(() => jest.clearAllMocks());

describe("native first value", () => {
  it("shows the prepared answer and source only after an explicit question", async () => {
    let tree;
    await act(async () => { tree = renderer.create(<FirstValueExample />); });
    await act(async () => tree.root.findByProps({ title: "Beispiel ausprobieren" }).props.onPress());
    expect(JSON.stringify(tree.toJSON())).toContain(example.notice);
    expect(JSON.stringify(tree.toJSON())).toContain(example.letter);
    await act(async () => tree.root.findByProps({ title: "Was ist wichtig?" }).props.onPress());
    expect(JSON.stringify(tree.toJSON())).toContain("12 € überweisen");
    expect(JSON.stringify(tree.toJSON())).toContain("Bis zum 5. Juni");
    await act(async () => tree.root.findByProps({ title: example.question }).props.onPress());
    expect(JSON.stringify(tree.toJSON())).toContain(example.answer);
    expect(JSON.stringify(tree.toJSON())).toContain(example.quote);
    await act(async () => tree.root.findByProps({ title: "In den Beispielplan" }).props.onPress());
    expect(JSON.stringify(tree.toJSON())).toContain("Im Beispielplan");
    expect(recordFirstValueEvent).not.toHaveBeenCalled();
    await act(async () => tree.root.findByProps({ title: "Beispiel schließen" }).props.onPress());
    expect(JSON.stringify(tree.toJSON())).not.toContain(example.answer);
    await act(async () => tree.unmount());
  });

  it("keeps the signed-out example separate from the login action until the plan", async () => {
    const start = jest.fn();
    let tree;
    await act(async () => { tree = renderer.create(<FirstValueExample featured onContinue={start} />); });
    const buttons = () => tree.root.findAllByType("OrdiloButton").map(button => button.props.title);
    expect(buttons()).toEqual(["Was ist wichtig?"]);
    act(() => tree.root.findByProps({ title: "Was ist wichtig?" }).props.onPress());
    expect(buttons()).toEqual(["In den Beispielplan"]);
    act(() => tree.root.findByProps({ title: "In den Beispielplan" }).props.onPress());
    expect(start).not.toHaveBeenCalled();
    act(() => tree.root.findByProps({ title: "Loslegen" }).props.onPress());
    expect(start).toHaveBeenCalledTimes(1);
    expect(recordFirstValueEvent).not.toHaveBeenCalled();
    await act(async () => tree.unmount());
  });

  // The planner tab is named "list" since tasks and appointments share it;
  // the analytics dimension keeps its original value so the funnel stays
  // comparable across the rename.
  it.each([
    [1, 0, "Zum Kalender", "calendar", "calendar"],
    [0, 2, "Zu den Aufgaben", "list", "tasks"],
  ])("opens the correct planner tab for saved outcomes", async (eventsCreated, tasksKept, label, tab, destination) => {
    let tree;
    await act(async () => { tree = renderer.create(<DocumentNextStep documentId="doc-1" title="Brief" eventsCreated={eventsCreated} tasksKept={tasksKept} />); });
    await act(async () => tree.root.findByProps({ title: label }).props.onPress());
    expect(mockReplace).toHaveBeenCalledWith({ pathname: "/(tabs)/plan", params: { tab } });
    expect(recordFirstValueEvent).toHaveBeenCalledWith("family-1", {
      name: "document_next_step_selected", documentId: "doc-1", destination,
    });
    await act(async () => tree.unmount());
  });

  it("opens the persisted scan result directly", async () => {
    savedTarget.mockResolvedValueOnce({ kind: "event", id: "outing", label: "Ausflug am 12. Juni ansehen" });
    let tree;
    await act(async () => { tree = renderer.create(<DocumentNextStep documentId="doc-1" title="Brief" eventsCreated={1} tasksKept={1} />); });
    await act(async () => tree.root.findByProps({ title: "Ausflug am 12. Juni ansehen" }).props.onPress());
    expect(mockReplace).toHaveBeenCalledWith({ pathname: "/(tabs)/plan", params: { tab: "calendar", event: "outing", saved: "1" } });
    await act(async () => tree.unmount());
  });

  it("prepares a document question when there is no task or appointment", async () => {
    let tree;
    await act(async () => { tree = renderer.create(<DocumentNextStep documentId="doc-1" title="Brief" eventsCreated={0} tasksKept={0} />); });
    await act(async () => tree.root.findByProps({ title: "Ordilo dazu fragen" }).props.onPress());
    expect(mockReplace).toHaveBeenCalledWith({
      pathname: "/suche", params: { q: "Was ist in „Brief“ wichtig? Bitte zeig mir die Fundstelle." },
    });
    await act(async () => tree.unmount());
  });

  it("steps behind a waiting durable import instead of competing as another primary action", async () => {
    let tree;
    await act(async () => {
      tree = renderer.create(
        <DocumentNextStep
          documentId="doc-1"
          title="Brief"
          eventsCreated={1}
          tasksKept={0}
          variant="outline"
        />,
      );
    });
    expect(tree.root.findByProps({ title: "Zum Kalender" }).props.variant).toBe("outline");
    await act(async () => tree.unmount());
  });
});
