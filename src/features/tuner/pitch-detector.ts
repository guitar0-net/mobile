// SPDX-FileCopyrightText: 2026 Andrey Kotlyar <guitar0.app@gmail.com>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { PitchDetector } from "pitchy";
import { Platform } from "react-native";
import { AudioManager, AudioRecorder } from "react-native-audio-api";

const SAMPLE_RATE = 44100;
const BUFFER_SIZE = 4096; // ~93ms per callback at 44100 Hz
const CLARITY_THRESHOLD = 0.75;

export type PitchResult = {
  frequency: number;
  clarity: number;
};

type PitchDetectionHandlers = {
  onPitch: (result: PitchResult | null) => void;
  onError: (error: Error) => void;
};

export async function requestMicPermission(): Promise<boolean> {
  const status = await AudioManager.requestRecordingPermissions();
  return status === "Granted";
}

export function startPitchDetection({
  onPitch,
  onError,
}: PitchDetectionHandlers): () => void {
  const detector = PitchDetector.forFloat32Array(BUFFER_SIZE);
  const recorder = new AudioRecorder();
  let stopped = false;

  recorder.onAudioReady(
    { sampleRate: SAMPLE_RATE, bufferLength: BUFFER_SIZE, channelCount: 1 },
    ({ buffer }) => {
      const samples = buffer.getChannelData(0);
      if (samples.length !== BUFFER_SIZE) return;
      const [frequency, clarity] = detector.findPitch(samples, SAMPLE_RATE);
      onPitch(clarity >= CLARITY_THRESHOLD ? { frequency, clarity } : null);
    },
  );

  runExclusively(async () => {
    if (stopped) return;
    try {
      await allowRecording();
      if (stopped) return;
      const result = await recorder.start();
      if (result.status === "error") throw new Error(result.message);
    } catch (error) {
      if (!stopped) onError(withoutDeviceNames(error));
    }
  });

  return () => {
    stopped = true;
    recorder.clearOnAudioReady();
    runExclusively(async () => {
      await recorder.stop();
      restorePlayback();
    });
  };
}

let lastOperation: Promise<void> = Promise.resolve();

function runExclusively(operation: () => Promise<void>): void {
  lastOperation = lastOperation.then(operation).catch(() => {});
}

async function allowRecording(): Promise<void> {
  if (Platform.OS !== "ios") return;
  AudioManager.setAudioSessionOptions({
    iosCategory: "playAndRecord",
    iosMode: "default",
    iosOptions: ["defaultToSpeaker", "allowBluetoothA2DP"],
  });
  await AudioManager.setAudioSessionActivity(true);
}

function restorePlayback(): void {
  if (Platform.OS !== "ios") return;
  AudioManager.setAudioSessionOptions({ iosCategory: "playback", iosMode: "default" });
}

function withoutDeviceNames(error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error);
  return new Error(message.replace(/; route=.*/s, ""));
}
