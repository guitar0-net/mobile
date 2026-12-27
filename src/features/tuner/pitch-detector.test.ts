// SPDX-FileCopyrightText: 2026 Andrey Kotlyar <guitar0.app@gmail.com>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { Platform } from "react-native";
import * as audioApi from "react-native-audio-api";

import { startPitchDetection } from "./pitch-detector";

const { audioDevice } = audioApi as unknown as {
  audioDevice: {
    category: string;
    microphoneBroken: boolean;
    input: unknown;
    optionsCalls: unknown[];
    reset: () => void;
    play: (frequency: number) => void;
  };
};

async function settle() {
  for (let turn = 0; turn < 30; turn++) {
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
}

function listen() {
  const onPitch = jest.fn();
  const onError = jest.fn();
  const stop = startPitchDetection({ onPitch, onError });
  return { onPitch, onError, stop };
}

beforeEach(() => {
  audioDevice.reset();
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("on iOS", () => {
  beforeEach(() => {
    jest.replaceProperty(Platform, "OS", "ios");
  });

  it("detects the played string", async () => {
    const { onPitch, onError } = listen();
    await settle();

    audioDevice.play(110);

    expect(onError).not.toHaveBeenCalled();
    expect(onPitch).toHaveBeenCalledTimes(1);
    expect(onPitch.mock.calls[0][0].frequency).toBeCloseTo(110, 0);
  });

  it("returns the session to playback after it stops", async () => {
    const { stop } = listen();
    await settle();
    expect(audioDevice.category).toBe("playAndRecord");

    stop();
    await settle();

    expect(audioDevice.input).toBeNull();
    expect(audioDevice.category).toBe("playback");
  });

  it("keeps listening when it is restarted before the previous stop finishes", async () => {
    const first = listen();
    await settle();

    first.stop();
    const second = listen();
    await settle();
    audioDevice.play(110);

    expect(second.onError).not.toHaveBeenCalled();
    expect(first.onPitch).not.toHaveBeenCalled();
    expect(second.onPitch).toHaveBeenCalledTimes(1);
    expect(audioDevice.category).toBe("playAndRecord");
  });

  it("does not leave the microphone on when it is stopped before it starts", async () => {
    const { onPitch, stop } = listen();
    stop();
    await settle();

    audioDevice.play(110);

    expect(onPitch).not.toHaveBeenCalled();
    expect(audioDevice.optionsCalls).not.toContainEqual(
      expect.objectContaining({ iosCategory: "playAndRecord" }),
    );
  });

  it("does not turn the microphone on when it is stopped while the session is being set up", async () => {
    const start = jest.spyOn(audioApi.AudioRecorder.prototype, "start");
    const { stop } = listen();
    await Promise.resolve();
    expect(audioDevice.optionsCalls).toHaveLength(1);

    stop();
    await settle();

    expect(start).not.toHaveBeenCalled();
    expect(audioDevice.category).toBe("playback");
  });
});

it("reports a failed start without the names of the user's audio devices", async () => {
  audioDevice.microphoneBroken = true;
  const { onError } = listen();
  await settle();

  expect(onError).toHaveBeenCalledTimes(1);
  const { message } = onError.mock.calls[0][0];
  expect(message).toContain("Failed to start native recorder");
  expect(message).not.toContain("AirPods");
});

it("does not report a failed start after it was stopped", async () => {
  const { onError, stop } = listen();
  const start = jest
    .spyOn(audioApi.AudioRecorder.prototype, "start")
    .mockImplementation(async () => {
      stop();
      return { status: "error", message: "Failed to start native recorder" };
    });
  await settle();

  expect(start).toHaveBeenCalledTimes(1);
  expect(onError).not.toHaveBeenCalled();
});

it("leaves the audio session alone on Android", async () => {
  jest.replaceProperty(Platform, "OS", "android");
  const { onPitch, stop } = listen();
  await settle();
  audioDevice.play(110);
  stop();
  await settle();

  expect(onPitch).toHaveBeenCalledTimes(1);
  expect(audioDevice.optionsCalls).toHaveLength(0);
});
