import {
  createIcons,
  Activity,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  ChevronDown,
  Copy,
  Download,
  Expand,
  Fullscreen,
  Gamepad2,
  Globe,
  Keyboard,
  LogIn,
  LogOut,
  Menu,
  Orbit,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Settings2,
  Shield,
  Target,
  Trophy,
  UserRound,
  Users,
  Volume2,
  VolumeX,
  X,
  Camera,
  BookOpen,
  Maximize,
  Minimize,
  Share2,
  KeyRound,
  Radio,
  Satellite,
  Focus,
  ArrowUp,
  ArrowDown,
  Hand,
  ChartLine,
  ChevronLeft,
  Signal,
  SlidersHorizontal,
  Medal,
  Trash2,
  Crosshair,
  CircleHelp,
  Image,
  ExternalLink,
} from "lucide";
export const $ = <T extends HTMLElement = HTMLElement>(s: string) =>
  document.querySelector<T>(s)!;
export const all = (s: string) =>
  Array.from(document.querySelectorAll<HTMLElement>(s));
export const app = $("#app"),
  dialog = $<HTMLDialogElement>("#dialog");
export const icons = () =>
  createIcons({
    icons: {
      Activity,
      ArrowLeft,
      ArrowRight,
      Check,
      ChevronRight,
      ChevronDown,
      Copy,
      Download,
      Expand,
      Fullscreen,
      Gamepad2,
      Globe,
      Keyboard,
      LogIn,
      LogOut,
      Menu,
      Orbit,
      Pause,
      Play,
      Plus,
      RotateCcw,
      Settings2,
      Shield,
      Target,
      Trophy,
      UserRound,
      Users,
      Volume2,
      VolumeX,
      X,
      Camera,
      BookOpen,
      Maximize,
      Minimize,
      Share2,
      KeyRound,
      Radio,
      Satellite,
      Focus,
      ArrowUp,
      ArrowDown,
      Hand,
      ChartLine,
      ChevronLeft,
      Signal,
      SlidersHorizontal,
      Medal,
      Trash2,
      Crosshair,
      CircleHelp,
      Image,
      ExternalLink,
    },
  });
export const icon = (name: string) =>
  `<i data-lucide="${name}" aria-hidden="true"></i>`;
export const esc = (v: unknown) =>
  String(v)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
export function btn(a: string, label: string, i = "", css = "") {
  return `<button class="${css}" data-a="${esc(a)}">${i ? icon(i) : ""}${label}</button>`;
}
export function ib(a: string, label: string, i: string) {
  return `<button class="ib" data-a="${esc(a)}" aria-label="${label}" title="${label}">${icon(i)}</button>`;
}
export function read<T>(k: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem("op:" + k) ?? "null") ?? fallback;
  } catch {
    return fallback;
  }
}
export function save(k: string, v: unknown) {
  try {
    localStorage.setItem("op:" + k, JSON.stringify(v));
  } catch {
    toast("Browser storage unavailable");
  }
}
let timer = 0;
export function toast(t: string) {
  const el = $("#toast");
  (dialog.open ? dialog : document.body).append(el);
  el.textContent = t;
  el.classList.add("visible");
  clearTimeout(timer);
  timer = window.setTimeout(() => el.classList.remove("visible"), 3800);
}
export function modal(title: string, body: string, back = "close") {
  document.body.append($("#toast"));
  dialog.innerHTML = `<div class="dialogTitle"><h2>${esc(title)}</h2>${ib(back, "Close", "x")}</div>${body}`;
  icons();
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
export function close() {
  document.body.append($("#toast"));
  dialog.close();
  dialog.innerHTML = "";
}
export function pretty(t: number) {
  return (
    Math.floor(t / 3600) +
    "h " +
    String(Math.floor((t % 3600) / 60)).padStart(2, "0") +
    "m"
  );
}
export const defaults = {
  master: 70,
  effects: 65,
  music: 25,
  mute: false,
  vibration: false,
  quality: "auto" as "auto" | "low" | "medium" | "high",
  resolution: 100,
  shadows: true,
  fx: true,
  contrast: false,
  large: false,
  reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
  assist: false,
  touch: "auto",
  lefty: false,
  size: 56,
  opacity: 88,
  position: "edges",
  dead: 20,
  keys: [
    "ArrowLeft",
    "ArrowRight",
    "ArrowUp",
    "ArrowDown",
    "KeyQ",
    "KeyE",
    "Space",
    "KeyC",
    "Escape",
    "Enter",
    "KeyF",
  ],
  pad: [14, 15, 12, 13, 4, 5, 0, 3, 9],
};
export function normalizePrefs(value: unknown): typeof defaults {
  const result = structuredClone(defaults);
  if (!value || typeof value !== "object" || Array.isArray(value))
    return result;
  const source = value as Record<string, unknown>;
  const ranges = {
    master: [0, 100],
    effects: [0, 100],
    music: [0, 100],
    resolution: [50, 100],
    size: [48, 68],
    opacity: [35, 100],
    dead: [10, 60],
  } as const;
  for (const key of Object.keys(ranges) as (keyof typeof ranges)[]) {
    const n = source[key];
    const [min, max] = ranges[key];
    if (typeof n === "number" && Number.isFinite(n) && n >= min && n <= max)
      result[key] = n;
  }
  for (const key of [
    "mute",
    "vibration",
    "shadows",
    "fx",
    "contrast",
    "large",
    "reduced",
    "assist",
    "lefty",
  ] as const)
    if (typeof source[key] === "boolean") result[key] = source[key];
  if (
    typeof source.quality === "string" &&
    ["auto", "low", "medium", "high"].includes(source.quality)
  )
    result.quality = source.quality as typeof result.quality;
  if (
    typeof source.touch === "string" &&
    ["auto", "always", "never"].includes(source.touch)
  )
    result.touch = source.touch;
  if (
    typeof source.position === "string" &&
    ["edges", "inset"].includes(source.position)
  )
    result.position = source.position;
  if (
    Array.isArray(source.keys) &&
    source.keys.length === result.keys.length &&
    source.keys.every(
      (key) => typeof key === "string" && /^[A-Za-z0-9]{1,32}$/.test(key),
    )
  )
    result.keys = [...source.keys];
  if (
    Array.isArray(source.pad) &&
    source.pad.length === result.pad.length &&
    source.pad.every(
      (button) => Number.isInteger(button) && button >= 0 && button <= 31,
    )
  )
    result.pad = [...source.pad];
  return result;
}
export const prefs = normalizePrefs(read("prefs", {}));
export function apply() {
  save("prefs", prefs);
  for (const prop of [
    "contrast",
    "large",
    "reduced",
    "lefty",
    "assist",
  ] as const)
    document.body.classList.toggle(prop, prefs[prop]);
  document.body.classList.toggle("inset", prefs.position === "inset");
  document.body.style.setProperty("--touch", prefs.size + "px");
  document.body.style.setProperty("--alpha", String(prefs.opacity / 100));
}
export const labels = [
  "Left thruster",
  "Right thruster",
  "Speed up",
  "Slow down",
  "Away",
  "Toward",
  "Shutter",
  "Zoom mode",
  "Pause",
  "Confirm",
  "Fullscreen",
];
export const shortKey = (k: string) =>
  ({ ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓" })[k] ??
  k.replace(/^(Key|Digit)/, "");
