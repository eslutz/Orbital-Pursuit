import { all, $, dialog, prefs, shortKey, toast } from "./base";
type Device = "keyboard" | "touch" | "gamepad";
const held = new Map<string, number>();
let prev = new Set<number>(),
  id = -1,
  padName = "",
  blockPad = false;
export let device: Device = matchMedia("(pointer:coarse)").matches
  ? "touch"
  : "keyboard";
export const touch = () =>
  prefs.touch === "always" || (device === "touch" && prefs.touch !== "never");
export const pressed = () =>
  Array.from(held.values()).reduce((m, n) => m | (1 << n), 0);
// A tap that starts and ends between animation frames still fires for one tick.
let pulses = 0;
function hold(key: string, n: number) {
  held.set(key, n);
  pulses |= 1 << n;
}
export function takePulses() {
  const value = pulses;
  pulses = 0;
  return value;
}
export function release() {
  held.clear();
  pulses = 0;
  blockPad = true;
}
export let binding: { kind: "keys" | "pad"; index: number } | undefined;
export function cancelBinding() {
  binding = undefined;
}
export function bind(kind: "keys" | "pad", index: number) {
  binding = { kind, index };
  toast(
    "Press a " +
      (kind === "keys" ? "key" : "controller button") +
      " to assign · Esc to cancel",
  );
}
export function assign(value: string | number) {
  if (!binding) return;
  const map: (number | string)[] = prefs[binding.kind],
    n = binding.index,
    old = map.indexOf(value);
  if (old >= 0) map[old] = map[n];
  map[n] = value;
  binding = undefined;
}
export function hint(n: number) {
  if (device === "keyboard") return shortKey(prefs.keys[n]);
  if (device === "touch")
    return [
      "←",
      "→",
      "↑",
      "↓",
      "Q",
      "E",
      "Capture",
      "Zoom",
      "Menu",
      "Next",
      "Fullscreen",
    ][n];
  const family = /dual|playstation|054c|wireless controller/i.test(padName)
    ? ["×", "○", "□", "△", "L1", "R1"]
    : /nintendo|057e/i.test(padName)
      ? ["B", "A", "Y", "X", "L", "R"]
      : ["A", "B", "X", "Y", "LB", "RB"];
  const b = prefs.pad[n];
  return (
    [...family, "LT", "RT", "View", "Menu", "LS", "RS", "↑", "↓", "←", "→"][
      b
    ] ?? "B" + b
  );
}
export function vibrate() {
  if (!prefs.vibration) return;
  if (device === "gamepad")
    navigator
      .getGamepads()
      [id]?.vibrationActuator?.playEffect("dual-rumble", {
        duration: 90,
        strongMagnitude: 0.25,
        weakMagnitude: 0.4,
      })
      .catch(() => {});
  if (device === "touch") navigator.vibrate?.(25);
}
function focusNext(direction: number) {
  const items = all(
    (dialog.open ? "dialog" : "#app") + " :is(button,input,select,a[href])",
  ).filter((el) => el.offsetWidth && !el.matches(":disabled"));
  const at = items.indexOf(document.activeElement as HTMLElement);
  items[
    at === -1 ? 0 : (at + direction + items.length) % items.length
  ]?.focus();
}
export function initInput(
  active: () => boolean,
  launch: () => void,
  action: (n: number) => void,
  update: (assigned?: boolean) => void,
) {
  function select(d: Device) {
    if (device !== d) {
      device = d;
      update();
    }
  }
  addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (binding) {
      e.preventDefault();
      if (e.code === "Escape") binding = undefined;
      else if (binding.kind === "keys") assign(e.code);
      if (!binding) update(true);
      return;
    }
    if (!active()) return;
    select("keyboard");
    let n = prefs.keys.indexOf(e.code);
    if (n === -1) n = ["KeyA", "KeyD", "KeyW", "KeyS"].indexOf(e.code);
    if (
      !e.repeat &&
      n !== 8 &&
      n !== 10 &&
      !["Tab", "Shift", "Control", "Meta", "Alt", "Escape"].includes(e.key)
    )
      launch();
    if (n === -1) return;
    e.preventDefault();
    if (e.repeat) return;
    if (n < 6) hold(e.code, n);
    else action(n);
  });
  addEventListener("keyup", (e) => held.delete(e.code));
  addEventListener("pointerdown", (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-input]");
    if (e.pointerType === "touch") select("touch");
    if (!el || !active()) return;
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    launch();
    const n = Number(el.dataset.input);
    if (n < 6) hold("p" + e.pointerId, n);
    else action(n);
  });
  for (const name of ["pointercancel", "pointerup", "lostpointercapture"])
    document.addEventListener(name, (e) =>
      held.delete("p" + (e as PointerEvent).pointerId),
    );
  addEventListener("gamepaddisconnected", (e) => {
    if (e.gamepad.index === id) {
      id = -1;
      prev.clear();
      if (device === "gamepad") {
        if (active()) action(8);
        select(matchMedia("(pointer:coarse)").matches ? "touch" : "keyboard");
      }
    }
  });
  return function poll() {
    if (!navigator.getGamepads || document.hidden) return;
    const pads = Array.from(navigator.getGamepads()).filter(
      (p): p is Gamepad => !!p,
    );
    const pad =
      pads.find((p) => p.buttons.some((b) => b.pressed)) ??
      pads.find((p) => p.index === id) ??
      pads[0];
    if (!pad) return;
    id = pad.index;
    padName = pad.id;
    const next = new Set<number>();
    pad.buttons.forEach((b, i) => {
      if (b.pressed) next.add(i);
    });
    const [x, y] = pad.axes,
      threshold = prefs.dead / 100;
    [-x, x, -y, y].forEach((v, i) => {
      if (v > threshold) next.add([14, 15, 12, 13][i]);
    });
    if ($("#padtest"))
      $("#padtest").textContent =
        padName + " · " + (Array.from(next).join(", ") || "Ready");
    if (!next.size) blockPad = false;
    if (next.size && !blockPad) select("gamepad");
    for (let n = 0; n < 6; n++) held.delete("g" + n);
    if (!blockPad) {
      if (active())
        for (let n = 0; n < 6; n++)
          if (next.has(prefs.pad[n])) {
            held.set("g" + n, n);
            if (!prev.has(prefs.pad[n])) pulses |= 1 << n;
          }
      for (const b of next) {
        if (prev.has(b)) continue;
        if (binding?.kind === "pad") {
          assign(b);
          update(true);
          break;
        }
        if (active()) {
          const n = prefs.pad.indexOf(b);
          if (n !== 8) launch();
          if (n >= 6) action(n);
          else if (b === 8) action(9);
        } else if (b === 0) (document.activeElement as HTMLElement)?.click();
        else if (b === 1 || b === 9) action(8);
        else if ([12, 13, 14, 15].includes(b)) {
          const el = document.activeElement as HTMLInputElement;
          if (
            b > 13 &&
            (el?.type === "range" || el instanceof HTMLSelectElement)
          ) {
            if (el instanceof HTMLSelectElement)
              el.selectedIndex = Math.min(
                el.options.length - 1,
                Math.max(0, el.selectedIndex + (b === 14 ? -1 : 1)),
              );
            else if (b === 14) el.stepDown(5);
            else el.stepUp(5);
            el.dispatchEvent(new Event("input", { bubbles: true }));
          } else focusNext(b === 12 || b === 14 ? -1 : 1);
        }
      }
    }
    prev = next;
  };
}
