const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("doodleIsland", {
  // Window & desktop utilities
  setInteractive: (interactive) =>
    ipcRenderer.send("island:set-interactive", Boolean(interactive)),
  moveWindow: (dx, dy) =>
    ipcRenderer.send("island:move-window", { dx, dy }),
  readClipboard: () => ipcRenderer.invoke("clip"),
  quit: () => ipcRenderer.send("quit"),
  onToggle: (cb) => {
    const handler = () => cb();
    ipcRenderer.on("toggle", handler);
    return () => ipcRenderer.removeListener("toggle", handler);
  },
  onCollapse: (cb) => {
    const handler = () => cb();
    ipcRenderer.on("island:collapse", handler);
    return () => ipcRenderer.removeListener("island:collapse", handler);
  },
  onReveal: (cb) => {
    const handler = () => cb();
    ipcRenderer.on("island:reveal", handler);
    return () => ipcRenderer.removeListener("island:reveal", handler);
  },
  dismissIntro: () => ipcRenderer.send("island:dismiss-intro"),
  onClip: (cb) => {
    const handler = (_event, text) => cb(text);
    ipcRenderer.on("clip", handler);
    return () => ipcRenderer.removeListener("clip", handler);
  },

  // Gemini 4 Live & localhost backend bridge
  startLive: () => ipcRenderer.send("island:live-start"),
  stopLive: () => ipcRenderer.send("island:live-stop"),
  toggleMute: () => ipcRenderer.send("island:live-toggle-mute"),
  verifyPinForLive: (pin) => ipcRenderer.invoke("island:verify-pin-for-live", pin),
  verifyFaceForLive: (faceImage) => ipcRenderer.invoke("island:verify-face-for-live", faceImage),
  onLiveState: (cb) => {
    const handler = (_event, payload) => cb(payload);
    ipcRenderer.on("island:live-state", handler);
    return () => ipcRenderer.removeListener("island:live-state", handler);
  },
  onAudioOut: (cb) => {
    const handler = (_event, base64Pcm24k) => cb(base64Pcm24k);
    ipcRenderer.on("island:audio-out", handler);
    return () => ipcRenderer.removeListener("island:audio-out", handler);
  },
  onInterrupted: (cb) => {
    const handler = () => cb();
    ipcRenderer.on("island:audio-interrupted", handler);
    return () =>
      ipcRenderer.removeListener("island:audio-interrupted", handler);
  },

  // Discord live chat indicator & PIN-gated Inbox
  onDiscordState: (cb) => {
    const handler = (_event, payload) => cb(payload);
    ipcRenderer.on("island:discord-state", handler);
    return () => ipcRenderer.removeListener("island:discord-state", handler);
  },
  onInboxReceived: (cb) => {
    const handler = (_event, payload) => cb(payload);
    ipcRenderer.on("island:inbox-received", handler);
    return () => ipcRenderer.removeListener("island:inbox-received", handler);
  },
  getDiscordStatus: () => ipcRenderer.invoke("island:discord-status"),
  reportFocusState: (payload) => ipcRenderer.send("island:focus-state", payload),
  getAppLockStatus: () => ipcRenderer.invoke("island:app-lock-status"),
  verifyPin: (pin) => ipcRenderer.invoke("island:verify-pin", pin),
  getInbox: () => ipcRenderer.invoke("island:inbox-get"),
  updateInbox: (payload) => ipcRenderer.invoke("island:inbox-update", payload),
  deleteInbox: (payload) => ipcRenderer.invoke("island:inbox-delete", payload),
  replyInbox: (payload) => ipcRenderer.invoke("island:inbox-reply", payload),
  getSettings: () => ipcRenderer.invoke("island:settings-get"),
  setSettings: (patch) => ipcRenderer.invoke("island:settings-set", patch),
  onSettingsChanged: (cb) => {
    const handler = (_event, payload) => cb(payload);
    ipcRenderer.on("island:settings-changed", handler);
    return () => ipcRenderer.removeListener("island:settings-changed", handler);
  },
});
