import { prefs } from "./base";
const cues = [
  "thruster-loop",
  "thruster-release",
  "shutter",
  "photo-improved",
  "photo-invalid",
  "tutorial-step",
  "hard-deck",
  "mission-complete",
  "orbital-drift",
];
let ctx: AudioContext | undefined;
const buffers = new Map<string, AudioBuffer>();
const active = new Map<
  string,
  { src: AudioBufferSourceNode; gain: GainNode }
>();
export function unlock() {
  if (!window.AudioContext) return;
  if (!ctx) {
    ctx = new AudioContext();
    for (const key of cues)
      fetch("/audio/" + key + (key === "orbital-drift" ? ".mp3" : ".wav"))
        .then((r) => r.arrayBuffer())
        .then((b) => ctx!.decodeAudioData(b))
        .then((b) => buffers.set(key, b))
        .catch(() => {});
  }
  if (ctx.state === "suspended") void ctx.resume();
}
export function play(key: string, loop = false) {
  const buffer = buffers.get(key);
  if (!ctx || !buffer || prefs.mute) return;
  const src = ctx.createBufferSource(),
    gain = ctx.createGain();
  src.buffer = buffer;
  src.loop = loop;
  src.connect(gain).connect(ctx.destination);
  if (loop) {
    gain.gain.value = 0;
    active.set(key, { src, gain });
  } else
    gain.gain.value =
      ((prefs.master * prefs.effects) / 10000) *
      (key === "shutter" ? 0.423 : 0.4);
  src.start();
}
function toggle(key: string, on: boolean, level: number) {
  if (!ctx) return;
  if (on && !active.has(key)) play(key, true);
  const pair = active.get(key);
  if (!pair) return;
  const { src, gain } = pair;
  gain.gain.setTargetAtTime(
    on ? (prefs.master * level) / 10000 : 0,
    ctx.currentTime,
    on ? 0.01 : 0.021,
  );
  if (!on) {
    active.delete(key);
    src.stop(ctx.currentTime + 0.12);
    if (key === "thruster-loop" && !document.hidden) play("thruster-release");
  }
}
export function sound(flying: boolean, burning: boolean) {
  // Match the reviewed music and shutter balance at default volumes (25 and 65).
  toggle("orbital-drift", flying && !prefs.mute, prefs.music * 1.1);
  toggle("thruster-loop", burning && !prefs.mute, prefs.effects * 0.72);
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    sound(false, false);
    void ctx?.suspend();
  }
});
