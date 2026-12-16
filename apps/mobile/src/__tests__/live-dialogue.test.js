/* global jest, it, expect, beforeEach, afterEach */
import React from "react";
import renderer, { act } from "react-test-renderer";
import { useNativeLiveConversation } from "../lib/live-conversation";

const mockChannel = { readyState: "open", send: jest.fn(), close: jest.fn() };
const mockMic = { getTracks: () => [], release: jest.fn() };
jest.mock("react-native-webrtc", () => ({
  mediaDevices: { getUserMedia: async () => mockMic },
  RTCPeerConnection: class {
    iceGatheringState = "complete";
    localDescription = { sdp: "test" };
    createDataChannel() { return mockChannel; }
    async createOffer() { return {}; }
    async setLocalDescription() {}
    async setRemoteDescription() {}
    close() {}
  },
}));
jest.mock("../lib/supabase", () => ({
  getSupabase: () => ({auth:{ getSession: async () => ({data:{session:{access_token:"test"}}}) }}),
}));
jest.mock("../lib/live-audio-route", () => ({routeLiveAudioToSpeaker: jest.fn(), restoreLiveAudioRoute: jest.fn()}));
jest.mock("../lib/event-platform", () => ({getProductPlatform: () => "ios"}));
jest.mock("../lib/api", () => ({getApiUrl: () => "https://example.invalid"}));
jest.mock("expo-audio", () => ({setAudioModeAsync: async () => {}}));
jest.mock("expo-crypto", () => ({randomUUID: () => "test-id"}));

const originalFetch = global.fetch;
const live = React.createRef();
let tree;
function Harness({ onTurn }) {
  const state = useNativeLiveConversation({familyId: "test", onTurn, onError: jest.fn()});
  React.useImperativeHandle(live, () => state, [state]);
  return null;
}
function event(type, fields = {}) {
  mockChannel.onmessage({data:JSON.stringify({type:"session." + type, ...fields})});
}
async function delegate(delta, id) {
  await act(async () => {
    event("input_transcript.delta", {delta});
    event("delegation.created", {delegation:{id, target:"client"}});
    jest.advanceTimersByTime(250);
  });
}
beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  global.fetch = jest.fn(async () => ({
    ok: true, json: async () => ({session_id:"s", sdp:"test", model:"gpt-live-1"}),
  }));
});
afterEach(async () => {
  await act(async () => { live.current.stop(); event("closed"); tree.unmount(); });
  global.fetch = originalFetch;
  jest.useRealTimers();
});

it("interrupts a pending lookup, speaks only the correction and returns to listening", async () => {
  let finish;
  const onTurn = jest.fn()
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockResolvedValueOnce("Für Emma um acht.");
  await act(async () => { tree = renderer.create(<Harness onTurn={onTurn} />); });
  await act(async () => { await live.current.start(); event("started"); });
  await delegate("Wann fährt Hannah?", "old");
  await delegate("Nein, ich meine Emma.", "new");
  expect(onTurn.mock.calls[0][2].aborted).toBe(true);
  await act(async () => { finish("Alte Antwort"); });
  expect(onTurn).toHaveBeenCalledTimes(2);
  expect(mockChannel.send).toHaveBeenCalledTimes(1);
  expect(JSON.parse(mockChannel.send.mock.calls[0][0])).toMatchObject({
    delegation_id: "new", content: "Für Emma um acht.",
  });
  await act(async () => { event("output_transcript.delta", {delta:"Für Emma um acht."}); });
  expect(live.current.status).toBe("speaking");
  await act(async () => { jest.advanceTimersByTime(1500); });
  expect(live.current.status).toBe("listening");
});

it("does not interrupt saving or speak a ready answer twice", async () => {
  let save;
  const onTurn = jest.fn()
    .mockImplementationOnce((_question, emit) => {
      emit({type:"text", content:"Um acht."});
      emit({type:"answer_ready"});
      return new Promise(resolve => { save = resolve; });
    }).mockResolvedValueOnce("Am Schultor.");
  await act(async () => { tree = renderer.create(<Harness onTurn={onTurn} />); });
  await act(async () => { await live.current.start(); event("started"); });
  await delegate("Wann geht es los?", "one");
  expect(mockChannel.send).toHaveBeenCalledTimes(1);
  await delegate("Und wo?", "two");
  expect(onTurn.mock.calls[0][2].aborted).toBe(false);
  await act(async () => { save("Um acht."); });
  expect(mockChannel.send.mock.calls.map(([json]) => JSON.parse(json).content)).toEqual(["Um acht.", "Am Schultor."]);
});

it.each(["Guten Morgen!", "Guten Morgen", "Hallo Ordilo"])("keeps %s out of a delegated family question", async (greeting) => {
  const onTurn = jest.fn().mockResolvedValue("Keine Termine.");
  await act(async () => { tree = renderer.create(<Harness onTurn={onTurn} />); });
  await act(async () => {
    await live.current.start();
    event("started");
    event("input_transcript.delta", {delta:greeting});
    event("output_transcript.delta", {delta:"Hallo!"});
  });
  await delegate("Was steht heute an?", "plan");
  expect(onTurn.mock.calls[0][0]).toBe("Was steht heute an?");
});

it("keeps a delivered answer saving after the session closes", async () => {
  let finish;
  const onTurn = jest.fn((_question, emit) => {
    emit({type:"text", content:"Um acht."});
    emit({type:"answer_ready"});
    return new Promise(resolve => { finish = resolve; });
  });
  await act(async () => { tree = renderer.create(<Harness onTurn={onTurn} />); });
  await act(async () => { await live.current.start(); event("started"); });
  await delegate("Wann geht es los?", "one");
  await act(async () => { live.current.stop(); event("closed"); });
  expect(onTurn.mock.calls[0][2].aborted).toBe(false);
  await act(async () => { finish("Um acht."); });
  expect(live.current.status).toBe("idle");
});
