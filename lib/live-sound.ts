function playChime(frequencies: number[], duration = 0.16) {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    frequencies.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + idx * 0.075;

      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.08, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(start);
      osc.stop(start + duration + 0.02);
    });

    setTimeout(() => {
      void ctx.close().catch(() => {});
    }, (frequencies.length * 75 + duration * 1000 + 100));
  } catch {
    // Ignore audio errors
  }
}

export function playLiveStartSound() {
  playChime([523.25, 783.99], 0.18);
}

export function playLiveEndSound() {
  playChime([659.25, 440], 0.16);
}

export function playLiveConnectedSound() {
  playChime([587.33, 880], 0.14);
}

export function playTapSound() {
  playChime([480], 0.045);
}
