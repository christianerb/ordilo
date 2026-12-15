/* global jest, describe, it, expect */
import React from "react";
import renderer, { act } from "react-test-renderer";
import { ChatComposer, ChatThinkingState } from "../components/chat";
import { ChatMarkdown } from "../components/chat-markdown";

jest.mock("react-native-reanimated", () => ({ __esModule: true, default: { View: require("react-native").View, Text: require("react-native").Text }, useReducedMotion: () => true }));
jest.mock("../theme/motion", () => ({ feedbackEntering: () => undefined, feedbackExiting: () => undefined }));
jest.mock("lucide-react-native", () => new Proxy({}, { get: (_target, name) => name === "__esModule" ? true : String(name) }));
jest.mock("../components/ui", () => ({ OrdiloButton: "OrdiloButton", Skeleton: "Skeleton" }));
jest.mock("../components/contacts", () => ({ ContactActionGrid: "ContactActionGrid", openContactHref: jest.fn() }));
jest.mock("../components/chat-evidence", () => ({ ChatEvidence: "ChatEvidence" }));

describe("native conversation rendering", () => {
  it("keeps an actionable stop control while the answer is running", async () => {
    const stop = jest.fn(); let tree;
    await act(async () => { tree = renderer.create(<ChatComposer busy value="" inputRef={{ current: null }} onChange={() => {}} onSend={() => {}} onStop={stop} />); });
    const control = tree.root.findAllByProps({ accessibilityLabel: "Antwort stoppen" })[0];
    expect(control.props.disabled).toBe(false);
    act(() => control.props.onPress());
    expect(stop).toHaveBeenCalledTimes(1);
    await act(async () => tree.unmount());
  });
  it("does not offer to stop a completed answer during saving", async () => {
    let tree;
    await act(async () => {
      tree = renderer.create(<ChatComposer busy value="Entwurf" inputRef={{ current: null }} onChange={() => {}} onSend={() => {}} />);
    });
    expect(tree.root.findAllByProps({ accessibilityLabel: "Antwort stoppen" })).toHaveLength(0);
    expect(tree.root.findAllByProps({ accessibilityLabel: "Wird gespeichert" })[0].props.disabled).toBe(true);
    await act(async () => tree.unmount());
  });

  it("uses one primary composer action for live voice and sending", async () => {
    const live = jest.fn();
    const send = jest.fn();
    const props = {
      busy: false,
      inputRef: { current: null },
      onChange: () => {},
      onLiveStart: live,
      onSend: send,
    };
    let tree;
    await act(async () => {
      tree = renderer.create(<ChatComposer {...props} value="" />);
    });
    const liveControl = tree.root.findByProps({
      accessibilityLabel: "Live mit Ordilo sprechen, Premium",
    });
    expect(liveControl.props.disabled).toBe(false);
    act(() => liveControl.props.onPress());
    expect(live).toHaveBeenCalledTimes(1);

    await act(async () => {
      tree.update(<ChatComposer {...props} value="Was steht morgen an?" />);
    });
    expect(tree.root.findAllByProps({
      accessibilityLabel: "Live mit Ordilo sprechen, Premium",
    })).toHaveLength(0);
    const sendControl = tree.root.findByProps({ accessibilityLabel: "Frage senden" });
    expect(sendControl.props.disabled).toBe(false);
    act(() => sendControl.props.onPress());
    expect(send).toHaveBeenCalledTimes(1);
    await act(async () => tree.unmount());
  });
  it("renders bold values and table cells without exposing Markdown syntax", async () => {
    let tree;
    await act(async () => { tree = renderer.create(<ChatMarkdown text={"Gültig bis **31. August 2027**.\n\n| Person | Ticket |\n| --- | --- |\n| Hannah | gültig |"} />); });
    const output = JSON.stringify(tree.toJSON());
    expect(output).toContain("31. August 2027");
    expect(output).toContain("Hannah");
    expect(output).not.toContain("**");
    expect(output).not.toContain("| --- |");
    await act(async () => tree.unmount());
  });
  it("announces real search activity without stacking animated placeholders", async () => {
    let tree;
    await act(async () => { tree = renderer.create(<ChatThinkingState toolCalls={[{ toolName: "read_document", state: "start" }]} />); });
    const output = JSON.stringify(tree.toJSON());
    expect(output).toContain("Liest die passende Stelle nach");
    expect(output).not.toContain("ActivityIndicator");
    // The pulsing placeholder is the one animated device in the wait.
    expect(tree.root.findAllByType("Skeleton").length).toBeGreaterThan(0);
    await act(async () => tree.unmount());
  });
  it("shows the finished steps behind the current one, and never the current one twice", async () => {
    let tree;
    await act(async () => { tree = renderer.create(<ChatThinkingState toolCalls={[
      { toolName: "search_documents", state: "start" },
      { toolName: "search_documents", state: "done" },
      { toolName: "read_document", state: "start" },
    ]} />); });
    const labels = tree.root.findAllByType(require("react-native").Text).map((node) => node.props.children);
    expect(labels).toContain("Durchsucht deine Dokumente");
    expect(labels.filter((label) => label === "Liest die passende Stelle nach …")).toHaveLength(1);
    expect(labels).not.toContain("Liest die passende Stelle nach");
    await act(async () => tree.unmount());
  });
});
