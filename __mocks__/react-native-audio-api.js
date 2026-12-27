// SPDX-FileCopyrightText: 2026 Andrey Kotlyar <guitar0.app@gmail.com>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

const { Platform } = require("react-native");

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * One microphone shared by every recorder, as in the native library: iOS records only
 * in `playAndRecord`, session options apply later than the call that sets them, and
 * stopping any recorder detaches the current input.
 */
const audioDevice = {
  reset() {
    this.category = "playback";
    this.microphoneBroken = false;
    this.optionsCalls = [];
    this.pendingOptions = Promise.resolve();
    this.input = null;
  },
  play(frequency) {
    if (!this.input?.listener) return;
    const { options, callback } = this.input.listener;
    const samples = Float32Array.from({ length: options.bufferLength }, (_, i) =>
      Math.sin((2 * Math.PI * frequency * i) / options.sampleRate),
    );
    callback({ buffer: { getChannelData: () => samples } });
  },
};
audioDevice.reset();

const AudioManager = {
  requestRecordingPermissions: jest.fn().mockResolvedValue("Granted"),
  setAudioSessionOptions(options) {
    audioDevice.optionsCalls.push(options);
    audioDevice.pendingOptions = audioDevice.pendingOptions
      .then(() => delay(2))
      .then(() => {
        audioDevice.category = options.iosCategory;
      });
  },
  setAudioSessionActivity: () => audioDevice.pendingOptions,
};

class AudioRecorder {
  listener = null;

  onAudioReady(options, callback) {
    this.listener = { options, callback };
  }

  clearOnAudioReady() {
    this.listener = null;
  }

  async start() {
    const canRecord = Platform.OS !== "ios" || audioDevice.category === "playAndRecord";
    await delay(1);
    if (audioDevice.microphoneBroken || !canRecord) {
      return {
        status: "error",
        message:
          "Failed to start native recorder; session={active=true}; route={inputs=[], outputs=[Anna's AirPods(BluetoothA2DPOutput,00:11:22)]}",
      };
    }
    audioDevice.input = this;
    return { status: "success" };
  }

  async stop() {
    await delay(15);
    audioDevice.input = null;
    return { status: "success" };
  }
}

module.exports = { AudioManager, AudioRecorder, audioDevice };
