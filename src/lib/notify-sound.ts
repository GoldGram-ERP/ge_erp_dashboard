// The sound of a new notification (owner, 2026-12-03): a short, soft two-note chime made in the browser (WebAudio), no audio file. A browser
// that blocks sound until the page is used, or has no audio, plays nothing and says nothing. Muted from the notifications panel (stores/ui).
let ctx: AudioContext | null = null;

export function playChime(): void {
  try {
    const Ctx = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
    if (!Ctx) return;
    ctx ??= new Ctx();
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    const start = ctx.currentTime + 0.01;
    // E6 then A6, each a quick soft bell: a sine with a fast attack and an exponential fade.
    [[1318.5, 0], [1760, 0.13]].forEach(([hz, at]) => {
      const osc = ctx!.createOscillator(), gain = ctx!.createGain();
      osc.type = "sine";
      osc.frequency.value = hz;
      gain.gain.setValueAtTime(0.0001, start + at);
      gain.gain.exponentialRampToValueAtTime(0.18, start + at + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + at + 0.45);
      osc.connect(gain).connect(ctx!.destination);
      osc.start(start + at);
      osc.stop(start + at + 0.5);
    });
  } catch {
    /* no sound: never an error for the person */
  }
}
