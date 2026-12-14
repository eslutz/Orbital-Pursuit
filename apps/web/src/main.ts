import "@fontsource/barlow/latin-500.css";
import "@fontsource/barlow/latin-700.css";
import "@fontsource/barlow-condensed/latin-800-italic.css";
import "@fontsource/barlow-condensed/latin-600.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "./style.css";
import { api, ApiError } from "../../api/client";
import type {
  Profile,
  Run,
  AuthResult,
  Room,
  Ranking,
  Ticket,
} from "../../api/types";
import {
  LEVELS,
  RULES_VERSION,
  preview,
  type Replay,
} from "../../../packages/simulation";
import { Renderer } from "./render";
import { Flight, skipBox } from "./flight";
import {
  app,
  dialog,
  $,
  all,
  btn,
  ib,
  icon,
  icons,
  modal,
  close,
  esc,
  prefs,
  defaults,
  pretty,
  toast,
  apply,
  read,
  save,
  labels,
  shortKey,
} from "./base";
import {
  binding,
  bind,
  cancelBinding,
  device,
  release,
  initInput,
  hint,
} from "./input";
import { unlock } from "./audio";

let me: Profile | null = null,
  hero: Renderer | undefined,
  game: Flight | undefined,
  ticket: Ticket | undefined;
let board = "",
  limit = 10,
  skipped = false,
  paused = false,
  syncTimer = 0,
  ready = false,
  submitting = false,
  online = false;
let invite = location.pathname.startsWith("/join/")
  ? location.pathname.split("/")[2]
  : "";
let guestRuns: Run[] = read("guest", []);
let best = () => Math.max(0, ...guestRuns.map((r) => r.score));
const top = (title: string) =>
  `<header class="top"><button class="brand" data-a="home"><img src="/orbit.svg" alt="">${title}</button><div class="tools">${ib("sound", prefs.mute ? "Unmute" : "Mute", prefs.mute ? "volume-x" : "volume-2")}${document.fullscreenEnabled ? ib("full", "Fullscreen", "maximize") : ""}${ib("settings", "Settings", "settings-2")}<button data-a="profile" class="profile">${icon("user-round")}${me ? esc(me.callsign) : "Sign in"}</button></div></header>`;

const inputIcon = () => icon(device === "touch" ? "hand" : device);
function home() {
  hero?.dispose();
  const personal = me?.best ?? best();
  app.innerHTML = `<main class="home">
 ${top("Flight console")}
 <div class="targeting"><svg class="scope" viewBox="0 0 600 600" aria-hidden="true"><g fill="none" stroke="currentColor">
 <circle cx="300" cy="300" r="244" opacity=".35"/><circle cx="300" cy="300" r="263" stroke-dasharray="1 11" stroke-width="6" opacity=".65"/>
 <ellipse cx="300" cy="300" rx="363" ry="93" transform="rotate(-30 300 300)" stroke-dasharray="3 5" opacity=".72"/>
 <path d="M300 26v51M300 523v51M26 300h51M523 300h51" stroke-width="2"/>
 <path d="M94 165a244 244 0 0 1 128-96M475 470a244 244 0 0 1-132 70" stroke-width="3"/>
 </g></svg><canvas id="craft" aria-label="Orbital inspection satellite"></canvas><span class="object"><i></i> SV–01 &nbsp; / &nbsp; TARGET</span></div>
 <div class="launch"><div class="eyebrow"><span></span>Satellite inspection simulator</div>
 <h1>ORBITAL<br><em>PURSUIT</em></h1>
 <div class="launchControls"><button class="primary start" data-a="start">${icon("play")} Start campaign ${icon("chevron-right")}</button>
 <div class="choices">${skipBox(skipped)}${btn("guest", "Play as guest", "user-round", "quiet")}</div>
 <div class="homeLinks">${btn("leaderboard", "Leaderboard", "trophy")}${btn("rooms", "Competitions", "users")}${btn("help", "How to play", "book-open")}</div></div></div>
 <footer><div><span class="dot"></span><span id="serv">${online ? "Online" : ready ? "Local mode" : "Connecting"}</span><span class="divider"></span><span id="device">${inputIcon()} ${device}</span></div>
 <div><span>Personal best <b>${personal ? personal.toLocaleString() : "—"}</b></span>${me ? "<span>Rank <b>" + (me.rank ? "#" + me.rank : "—") + "</b></span>" : ""}<span class="divider"></span>${btn("privacy", "Privacy")}</div></footer></main>`;
  hero = new Renderer($("#craft"));
  icons();
}
function page(title: string, body: string, wide = false, parent = "home") {
  hero?.dispose();
  hero = undefined;
  app.innerHTML = `<main class="page">${top("Orbital Pursuit")}<article class="${wide ? "wide" : ""}">${btn(parent, parent === "settings" ? "Settings" : "Main menu", "arrow-left", "quiet")}<h2>${esc(title)}</h2>${body}</article></main>`;
  icons();
}
const settingsPages = {
  "settings-sound": ["Sound", "volume-2"],
  "settings-display": ["Display", "maximize"],
  "settings-accessibility": ["Accessibility", "focus"],
  "settings-bindings": ["Key bindings", "keyboard"],
  "settings-controller": ["Controller", "gamepad-2"],
  "settings-touch": ["Touch controls", "hand"],
} as const;
type SettingsPage = keyof typeof settingsPages;
function isSettingsPage(name: string): name is SettingsPage {
  return Object.hasOwn(settingsPages, name);
}
const routeMap: Record<string, string> = {
  home: "/",
  profile: "/profile",
  leaderboard: "/leaderboard",
  display: "/leaderboard/display",
  rooms: "/competitions",
  settings: "/settings",
  ...Object.fromEntries(
    Object.keys(settingsPages).map((key) => [
      key,
      key.replace("settings-", "/settings/"),
    ]),
  ),
  help: "/help",
  privacy: "/privacy",
};
function navigate(name: string, replace = false) {
  cancelBinding();
  if (game) {
    game.dispose();
    game = undefined;
  }
  close();
  paused = false;
  const path = routeMap[name] ?? "/";
  if (location.pathname !== path)
    history[replace ? "replaceState" : "pushState"]({}, "", path);
  if (name === "home") home();
  else if (name === "leaderboard" || name === "display")
    ranks(name === "display");
  else if (name === "rooms") rooms();
  else if (name === "profile") profile();
  else if (name === "settings") settings();
  else if (isSettingsPage(name)) settings(name);
  else if (name === "privacy")
    page(
      "Privacy",
      `<p>Guests play locally. Ranked play stores your callsign, passkey public credentials, recovery code hash, preferences, competition memberships and results. Your callsign and best score appear publicly. We do not request an email, password or biometric data.</p><p>Gameplay inputs are sent for score verification. Camera images stay on your device. The service uses session cookies, local settings and operational logs which can include connection metadata. No advertising trackers are included.</p><p>Remove your profile, credentials and rankings from your account page. Managed backups may retain records until their normal expiry.</p>${btn("profile", "Account settings", "user-round")}`,
    );
  else if (name === "help") page("Flight manual", help());
  else home();
  window.scrollTo(0, 0);
}
function current() {
  return (
    Object.keys(routeMap).find((k) => routeMap[k] === location.pathname) ??
    (location.pathname.startsWith("/join/") ? "rooms" : "home")
  );
}
function help() {
  return `<p>Photograph each illuminated face of the target. The blue circle marks 50 km. Enter it to shoot, but stay outside the red 10 km hard deck.</p><div class="grid">${labels
    .slice(0, 9)
    .map((n, i) => `<div class="row">${n} <kbd>${esc(hint(i))}</kbd></div>`)
    .join("")}</div>
 <h3>Fly the orbit</h3><p>The sun and clock start immediately. Your satellite holds position until your first input. Select the movement prompt to coast without burning fuel. Hold Right to stretch the dotted orbit left. Hold Left to draw it back into a circle, then keep holding to stretch it right. Up or W speeds you up along your path. Down or S slows you down. In a looping orbit, speed up to widen the loop or slow down to tighten it. Tap to reshape the dotted path. Release to coast. You can also use WASD, a controller’s D-pad or left stick, or the touch arrows. Levels 3 and 4 add Q and E (left and right bumpers) for depth. The target maneuvers once in levels 2 and 4.</p>
 <h3>Photograph the sunlit side</h3><p>Get close and line up between the sun and target. Keep the Chaser–Target–Sun angle (CATS) under 60°. In levels 1 and 2, aim for a diagonal view 30–60° from the horizontal within 30 km. The bottom face is worth double. <b class="green">Green is optimal</b>, <b class="yellow">yellow is valid</b> and <b class="red">red is invalid</b>. Each number shows the points you can add. One image can improve several faces.</p>
 <h3>Make every shot count</h3><p>Each attempt ends after 10 exposures, 12 simulated hours, 300 m/s of fuel or a hard-deck breach. Even invalid shots count. Once you have every face, choose Finish mission to keep your best photos or keep shooting to improve them. Complete every face without crossing the hard deck to advance. Your third failure ends the run. Save fuel and catch brief glints on Near Left and Near Right for bonus points. There is no time bonus.</p>`;
}
function input(name: string, placeholder: string, pattern = "", length = 40) {
  return `<input autocomplete="off" name="${name}" required maxlength="${length}" aria-label="${placeholder}" placeholder="${placeholder}" ${pattern ? 'pattern="' + pattern + '"' : ""}>`;
}
const callsign = () =>
  input("callsign", "Callsign", "[A-Za-z0-9_\\-]{2,20}", 20);
const form = (id: string, fields: string, submit: string) =>
  `<form id="${id}">${fields}<button class="primary" type="submit">${submit}</button></form>`;
const runHistory = (history: Run[]) =>
  `<h3>Campaign history</h3>${history.map((r) => `<details><summary>${new Date(r.date).toLocaleDateString()} · ${r.score} pts</summary>${breakdown(r)}</details>`).join("") || "No completed runs yet."}`;
function profile() {
  if (!me) {
    page(
      "Sign in or create an account",
      `<p>Play as a guest or reserve a unique callsign to enter global and private rankings. Sign in with a passkey on your device.</p>
 ${btn("login", "Sign in with passkey", "key-round", "primary")}
 <h3>Create an account</h3><p>Choose 2–20 letters, numbers, hyphens or underscores. Your callsign will be public.</p>${form("register", callsign(), "Create passkey")}
 <details><summary>Recover an account</summary>${form("recover", callsign() + input("code", "Recovery code", "", 128), "Recover")}</details>
 ${btn("guest", "Play as guest", "play")}${runHistory(guestRuns)}`,
    );
    return;
  }
  page(
    me.callsign,
    `<p>Best score &nbsp; <strong>${me.best}</strong> &nbsp; Global rank &nbsp; <strong>${me.rank ?? "—"}</strong></p>
 ${btn("rooms", "Competitions", "users")} ${btn("logout", "Sign out", "log-out")}
 ${read<Pending[]>("queue", []).some((p) => p.owner === me?.callsign) ? btn("retryScores", "Retry pending scores") : ""} ${runHistory(me.history)}
 <h3>Passkeys</h3>${me.passkeys.map((p) => `<div class="row">Registered ${new Date(p.date).toLocaleString()} ${me!.passkeys.length > 1 ? btn("removeKey:" + p.id, "Remove") : ""}</div>`).join("")}
 ${btn("addKey", "Add passkey", "plus")} ${btn("code", "New recovery code", "key-round")}
 <p>Without a passkey or your saved recovery code, you cannot recover this account.</p>${btn("delete", "Delete account", "trash-2", "red")}`,
  );
}
function auth(r: AuthResult) {
  me = r.profile;
  save("signedIn", true);
  loadPrefs();
  navigate(invite ? "rooms" : "profile", true);
  if (r.recoveryCode) showCode(r.recoveryCode);
  void sendPending();
}
function showCode(code: string) {
  modal(
    "Save your recovery code",
    `<p>This code can replace a lost passkey once. Keep the code or downloaded text file somewhere private. We cannot retrieve it for you.</p><pre>${esc(code)}</pre><div class="toolbar">${btn("copy", "Copy code", "copy")}${btn("downloadCode", "Save", "download")}${btn("close", "Done", "check", "primary")}</div>`,
  );
}
function roomCard(room: Room) {
  const { id, name, code, owner } = room;
  return `<section class="card"><h3>${esc(name)}</h3><div class="row">${code ? `<strong data-code="${code}">${code}</strong>${btn("shareRoom:" + code, "Share link", "share-2")}` : owner ? "Invitations disabled" : "Member"}</div>
 ${btn("board:" + id, "Rankings", "trophy")}
 ${owner ? btn("manage:rotate:" + id, "New code") + (code ? btn("manage:revoke:" + id, "Revoke") : "") + btn("confirmRoom:delete:" + id, "Delete", "", "red") : btn("confirmRoom:leave:" + id, "Leave")}
 <details><summary>Members · ${room.members.length}</summary>${room.members.map((n) => `<div class="row">${esc(n)} ${owner && n !== me?.callsign ? btn("confirmRoom:remove:" + id + ":" + n, "Remove") : ""}</div>`).join("")}</details></section>`;
}
function rooms() {
  if (!me) {
    page(
      "Competitions",
      `<p>Sign in to create a private leaderboard or join your friends with an invitation code.</p>${btn("profile", "Sign in or create an account", "user-round", "primary")}`,
    );
    return;
  }
  page(
    "Competitions",
    `<p>Ranked campaigns count toward your global best and your joined boards.</p>
 <h3>Join with a code</h3>${form("joinRoom", input("code", "Invitation code", "", 10), "Join")}
 <h3>Create a private leaderboard</h3>${form("createRoom", input("name", "Competition name"), "Create")}
 ${me.rooms.map(roomCard).join("")}`,
  );
  if (invite) $<HTMLInputElement>("#joinRoom input").value = invite;
}
function breakdown(r: Run | Ranking) {
  return (
    r.results
      .map(
        (m) =>
          `<div class="row">${m.level}. ${LEVELS[m.level - 1].name} <b>${m.score - m.difficultyBonus} / 500</b></div>`,
      )
      .join("") +
    `<div class="row">Difficult photography<b>+${r.results.reduce((a, m) => a + m.difficultyBonus, 0)}</b></div><div class="row">Fuel efficiency<b>+${r.bonus}</b></div><div class="row total">Total<b>${r.score.toLocaleString()} / 2,200</b></div>`
  );
}
function ranks(display: boolean) {
  const name = me?.rooms.find((r) => r.id === board)?.name ?? "Global";
  page(
    name + " leaderboard",
    `<div class="toolbar">${btn("refreshRanks", "Refresh")} ${btn("board:", "Global", "globe")} ${me?.rooms.map((r) => btn("board:" + r.id, esc(r.name))).join("") ?? ""}${btn("limit:10", "Top 10", "", limit === 10 ? "primary" : "")}${btn("limit:100", "Top 100", "", limit === 100 ? "primary" : "")}${display ? "" : btn("display", "Display", "external-link")}</div>
 <div id="ranks">Loading scores…</div>`,
    true,
  );
  void refreshBoard();
}
async function refreshBoard() {
  const el = $("#ranks") ?? $("#miniRanks");
  if (!el) return;
  const mini = el.id === "miniRanks";
  try {
    const rows = await api.leaderboard(mini ? "" : board, mini ? 10 : limit);
    if (!el.isConnected) return;
    el.className = !mini && limit === 100 ? "hundred" : "";
    el.innerHTML =
      rows
        .slice(0, mini ? 4 : limit)
        .map((r) => {
          const line = `<span class="rankrow ${me?.callsign === r.callsign ? "self" : ""}"><b>${r.rank}</b><span>${esc(r.callsign)}</span><b>${r.score.toLocaleString()}</b></span>`;
          return mini
            ? line
            : `<details><summary>${line}</summary>${breakdown(r)}</details>`;
        })
        .join("") || "<p>No verified scores yet.</p>";
  } catch {
    el.textContent = "Rankings offline";
  }
}
addEventListener("rankrefresh", refreshBoard);

function touchPreview() {
  const mode =
    prefs.touch === "never"
      ? "Hidden during flight"
      : prefs.touch === "always"
        ? "Always visible"
        : "Shown with touch input";
  return `<div class="previewHeader">Flight preview <span>${mode}</span></div>
<div class="touchDiagram" style="--preview-size:${esc(prefs.size)}" aria-hidden="true">
<svg viewBox="0 0 600 200" fill="none" stroke="#72c6ff">
<path d="M0 85H600 M300 0V200" opacity=".23"/>
<circle cx="300" cy="85" r="72" opacity=".55"/>
<ellipse cx="300" cy="85" rx="109" ry="37" transform="rotate(-18 300 85)" stroke-dasharray="5 6"/>
<circle cx="300" cy="85" r="17" stroke="#ff879e" fill="#ff67842e"/>
<path d="M300 85L404 51" opacity=".7"/>
<path d="M291 85h18" stroke="#ff879e" stroke-width="6"/>
<path d="M390 51h28" stroke="#83ffff" stroke-width="8"/>
<rect x="399" y="45" width="10" height="12" fill="#efffff"/>
</svg>
${prefs.touch === "never" ? "" : `<div class="touch" inert><div class="dpad">${["←", "→", "↑", "↓"].map((k) => `<button>${k}</button>`).join("")}</div><div class="shoot"><button>Q</button><button>E</button><button>${icon("camera")} Capture</button></div></div>`}
</div>
${prefs.touch === "never" ? "" : `<p>Hold ← to stretch the orbit right or → to stretch it left. The opposite arrow closes the loop before reversing it. ↑ speeds up and ↓ slows down. Release to coast. Tap Capture to take a photo. In levels 3 and 4, hold Q to move away or E to move toward you.</p>`}`;
}
function settings(section?: SettingsPage) {
  const pref = (
    k: keyof typeof prefs,
    label: string,
    opts?: string[] | number[],
  ) => {
    const value = prefs[k];
    return `<label class="row">${label}${typeof value === "boolean" ? `<input type="checkbox" data-pref="${k}" ${value ? "checked" : ""}>` : typeof value === "number" ? `<input data-pref="${k}" type="range" min="${opts?.[0] ?? 0}" max="${opts?.[1] ?? 100}" value="${value}"><output>${value}</output>` : `<select data-pref="${k}">${opts?.map((o) => `<option ${value === o ? "selected" : ""}>${o}</option>`)}</select>`}</label>`;
  };
  const pages: Record<SettingsPage, () => string> = {
    "settings-sound": () =>
      pref("mute", "Mute all") +
      pref("master", "Master") +
      pref("music", "Music") +
      pref("effects", "Effects"),
    "settings-display": () =>
      pref("quality", "Quality", ["auto", "low", "medium", "high"]) +
      pref("resolution", "Resolution %", [50, 100]) +
      pref("shadows", "Shadows") +
      pref("fx", "Effects"),
    "settings-accessibility": () =>
      pref("contrast", "High contrast") +
      pref("large", "Larger text") +
      pref("reduced", "Reduce motion") +
      pref("assist", "Quality symbols"),
    "settings-controller": () =>
      pref("dead", "Stick dead zone %", [10, 60]) +
      pref("vibration", "Vibration") +
      '<p id="padtest">Press a controller button to test.</p>',
    "settings-touch": () =>
      pref("touch", "Touch controls", ["auto", "always", "never"]) +
      pref("size", "Touch size", [48, 68]) +
      pref("opacity", "Opacity", [35, 100]) +
      pref("lefty", "Left-handed") +
      pref("position", "Position", ["edges", "inset"]) +
      `<section id="touchPreview">${touchPreview()}</section>`,
    "settings-bindings": () =>
      `<section class="keyBindings"><p>Select a key or controller button to reassign. Escape cancels.</p>${labels.map((label, i) => `<div class="row">${label}<div>${btn("bind:keys:" + i, esc(shortKey(prefs.keys[i])))} ${i < 9 ? btn("bind:pad:" + i, "Pad " + prefs.pad[i]) : ""}</div></div>`).join("")}</section>`,
  };
  const title = section ? settingsPages[section][0] : "Settings";
  const content = section
    ? pages[section]()
    : `<div class="stack settingsMenu">${Object.entries(settingsPages)
        .map(([key, [label, glyph]]) =>
          btn(key, label + icon("chevron-right"), glyph),
        )
        .join(
          "",
        )}</div><div class="toolbar">${btn("defaults", "Restore defaults", "rotate-ccw", "quiet")}${btn(game ? "pause" : "home", "Done", "check", "primary")}</div>`;
  if (game)
    modal(
      title,
      content +
        (section
          ? btn("settings", "Back to settings", "arrow-left", "quiet")
          : ""),
      section ? "settings" : "pause",
    );
  else page(title, content, false, section ? "settings" : "home");
}

function loadPrefs() {
  if (!me) return;
  for (const k of [
    "effects",
    "music",
    "master",
    "mute",
    "contrast",
    "large",
    "reduced",
    "assist",
  ] as const) {
    const v = me.preferences[k];
    if (
      typeof v === typeof defaults[k] &&
      (typeof v === "boolean" || (typeof v === "number" && v >= 0 && v <= 100))
    )
      Object.assign(prefs, { [k]: v });
  }
  apply();
}
function updatePrefs() {
  apply();
  if (game) game.inputChange();
  if (me) {
    clearTimeout(syncTimer);
    const { effects, music, master, mute, contrast, large, reduced, assist } =
      prefs;
    syncTimer = window.setTimeout(
      () =>
        api
          .preferences({
            effects,
            music,
            master,
            mute,
            contrast,
            large,
            reduced,
            assist,
          })
          .catch(() => toast("Preferences saved on this device")),
      500,
    );
  }
}
document.addEventListener("input", (e) => {
  const el = e.target as HTMLInputElement,
    k = el.dataset.pref;
  if (k) {
    const v =
      el.type === "checkbox"
        ? el.checked
        : el.type === "range"
          ? Number(el.value)
          : el.value;
    Object.assign(prefs, { [k]: v });
    if (el.type === "range") el.nextElementSibling!.textContent = String(v);
    updatePrefs();
    const preview = $("#touchPreview");
    if (preview && k === "size")
      $(".touchDiagram").style.setProperty(
        "--preview-size",
        String(prefs.size),
      );
    if (preview && k === "touch") {
      preview.innerHTML = touchPreview();
      icons();
    }
  }
  if (el.id === "skip" && !game) skipped = el.checked;
});

type Pending = { id: string; owner: string; events: Replay };
let status = "",
  lastPersonal = false,
  roomStatus = "";
async function sendPending() {
  if (!me || submitting) return;
  submitting = true;
  try {
    for (const item of read<Pending[]>("queue", [])) {
      if (item.owner !== me?.callsign) continue;
      let message = "Verified";
      try {
        await api.submit(item.id, item.events);
        me = await api.me();
        if (me) {
          message += " · Best " + me.best + " pts · Rank #" + me.rank;
          const who = me.callsign;
          if (ticket?.id === item.id)
            roomStatus = (
              await Promise.all(
                me.rooms.slice(0, 10).map(async (r) => {
                  try {
                    const rank = (await api.leaderboard(r.id, 100)).find(
                      (row) => row.callsign === who,
                    );
                    return rank ? " · " + r.name + " #" + rank.rank : "";
                  } catch {
                    return "";
                  }
                }),
              )
            ).join("");
        }
      } catch (err) {
        if (
          !(err instanceof ApiError) ||
          ![400, 403, 404, 409, 410, 422].includes(err.status)
        ) {
          status = "Pending · retry from your profile or reconnect";
          break;
        }
        message = "Rejected · " + err.message;
      }
      save(
        "queue",
        read<Pending[]>("queue", []).filter((p) => p.id !== item.id),
      );
      if (ticket?.id === item.id) status = message;
      else toast(message);
    }
  } finally {
    submitting = false;
    if ($("#verification"))
      $("#verification").textContent = status + roomStatus;
  }
}
addEventListener("online", sendPending);

async function start(asGuest: boolean) {
  if (game) return;
  if (!asGuest && me) {
    ticket = await api.startRun();
    if (ticket.rules !== RULES_VERSION)
      throw Error("Reload to use the current rules.");
  } else ticket = undefined;
  if (game) return;
  close();
  hero?.dispose();
  hero = undefined;
  history.pushState({}, "", "/play");
  game = new Flight(skipped, !!ticket, finish, levelReady);
  paused = false;
  skipped = false;
}
function levelReady() {
  const level = game!.s.level;
  modal(
    `Ready for level ${level}?`,
    `<p>The mission clock starts when you select Start level.</p>${btn("startLevel", "Start level", "play", "primary")}`,
  );
  $("dialog .dialogTitle button").remove();
  $('dialog [data-a="startLevel"]').focus();
}
function gallery() {
  if (!game) return "";
  return `<div class="review">${game.galleryHTML()}</div>`;
}
function finish() {
  const g = game!,
    s = g.s;
  if (["won", "over"].includes(s.status)) {
    const r: Run = {
      id: ticket?.id ?? String(Date.now()),
      results: s.results,
      bonus: s.bonus,
      date: new Date().toISOString(),
      score: s.total,
    };
    lastPersonal = s.total > (ticket ? me!.best : best());
    roomStatus = "";
    status = ticket ? "Verifying score…" : "Guest · stored locally";
    if (ticket && me) {
      save("queue", [
        ...read<Pending[]>("queue", []),
        { owner: me.callsign, id: ticket.id, events: g.log },
      ]);
      void sendPending();
    } else {
      guestRuns = [r, ...guestRuns].slice(0, 100);
      save("guest", guestRuns);
    }
  }
  results();
}
function results() {
  const g = game!,
    s = g.s,
    end = s.status === "over" || s.status === "won",
    retry = s.status === "retry";
  if (g.tutorial) {
    $("#toast").classList.remove("visible");
    modal(
      "Tutorial ended",
      `<p>Level ${s.level} · ${esc(s.reason)}. No campaign attempt used.</p>
      <div class="stack">${btn("retryTraining", "Retry tutorial", "rotate-ccw", "primary")}${btn("skip", "Skip tutorial", "arrow-right")}</div>`,
      "home",
    );
    // Closing this prompt must never abandon a campaign.
    $("dialog .dialogTitle button").remove();
    $('dialog [data-a="retryTraining"]').focus();
    return;
  }
  const title = end
    ? s.status === "won"
      ? "Campaign complete"
      : "Campaign ended"
    : retry
      ? "Attempt ended"
      : "Mission complete";
  const choices = end
    ? btn("again", "Play again", "play", "primary") +
      btn("leaderboard", "Leaderboard", "trophy") +
      btn("share", "Share", "share-2")
    : btn(
        "advance",
        retry ? "Retry level" : "Next level",
        "arrow-right",
        "primary",
      ) + (!retry ? skipBox(g.skip) : "");
  modal(
    title,
    `<p>Level ${s.level} · ${s.reason} · ${s.scores.filter(Boolean).length}/${s.scores.length} captured</p>
 <div class="row">${s.score - s.difficultyBonus} / 500 pts${s.difficultyBonus ? " + " + s.difficultyBonus + " bonus" : ""} · ${s.shots} shots · ${3 - s.attempt} attempts left</div>
 <p>Fuel ${(300 - s.fuel).toFixed(1)} m/s used · ${s.fuel.toFixed(1)} remaining<br>Time ${pretty(43200 - s.secondsLeft)} used · ${pretty(s.secondsLeft)} remaining</p>
 ${gallery()}
 ${end ? breakdown({ score: s.total, results: s.results, bonus: s.bonus, id: "", date: "" }) + "<p>" + (lastPersonal ? "Personal best · " : "") + '<span id="verification">' + esc(status + roomStatus) + "</span></p>" : "<p>Banked campaign score · " + (retry ? s.total - s.score : s.total) + " pts</p>"}
 <div class="toolbar">${choices}${btn("home", "Main menu")}</div>`,
    "home",
  );
}
function pause() {
  if (!game || game.s.status !== "flying" || $("dialog [data-a=startLevel]"))
    return;
  paused = true;
  game.pause();
  app.classList.add("paused");
  modal(
    "Flight paused",
    `<div class="stack">${btn("resume", "Resume", "play", "primary") + btn("settings", "Settings", "settings-2") + btn("help", "Flight manual", "book-open") + (game.canFinish ? btn("finishMission", "Finish mission", "check") : "") + (game.tutorial ? btn("skip", "Skip tutorial", "arrow-right") : btn("reset", "Restart level", "rotate-ccw")) + btn("exit", "Exit campaign", "log-out")}</div>`,
    "resume",
  );
}
function resume() {
  close();
  app.classList.remove("paused");
  paused = false;
  release();
  game?.inputChange();
}
function details() {
  if (!game) return;
  game.pause();
  paused = true;
  modal(
    "Flight data",
    `<p>Range ${preview(game.s).range.toFixed(1)} km · CATS ${Math.round(preview(game.s).cats)}° · ${game.s.fuel.toFixed(1)} m/s fuel remaining</p><div class="row">${$("#sensor").innerHTML}</div>
 ${gallery()}<div class="grid"><div>Range<canvas id="dr"></canvas></div><div>CATS<canvas id="dc"></canvas></div></div><h3>Global rankings</h3>${$("#miniRanks").innerHTML}
 ${btn("resume", "Resume", "play", "primary")}`,
    "resume",
  );
  game.drawGraph($("#dr"), 1);
  game.drawGraph($("#dc"), 2);
}
async function share(text: string) {
  if (navigator.share) await navigator.share({ text });
  else {
    await navigator.clipboard.writeText(text);
    toast("Copied");
  }
}
function confirmChoice(
  title: string,
  detail: string,
  a: string,
  back = "close",
) {
  modal(
    title,
    `<p>${esc(detail)}</p>${btn(back, "Cancel")} ${btn(a, "Confirm", "check", "primary")}`,
    back,
  );
}
async function run(action: string) {
  const [a, b, c, d] = action.split(":");
  if (binding) cancelBinding();
  const g = game;
  if (a in routeMap) {
    if (g && (a === "settings" || isSettingsPage(a))) {
      if (!paused) pause();
      settings(a === "settings" ? undefined : a);
      return;
    }
    if (g && a === "help") {
      modal("Flight manual", help(), "pause");
      return;
    }
    if (a === "display") {
      window.open(
        "/leaderboard/display?room=" +
          encodeURIComponent(board) +
          "&limit=" +
          limit,
        "_blank",
        "noopener",
      );
      return;
    }
    if (a === "home") skipped = false;
    app.classList.remove("paused");
    navigate(a);
    return;
  }
  switch (a) {
    case "start":
    case "guest":
      await start(a === "guest");
      break;
    case "again": {
      const local = !g?.ranked;
      navigate("home", true);
      await start(local);
      break;
    }
    case "close":
      close();
      break;
    case "exit":
      confirmChoice(
        "Exit campaign?",
        "Unsaved progress will be lost.",
        "home",
        "pause",
      );
      break;
    case "pause":
      pause();
      break;
    case "resume":
      resume();
      break;
    case "finishMission":
      if (g?.canFinish) {
        if (paused) resume();
        g.finishEarly();
      }
      break;
    case "reset":
      pause();
      confirmChoice(
        "Reset level?",
        "This uses one attempt and clears your current photos.",
        "resetNow",
        "pause",
      );
      break;
    case "resetNow":
      resume();
      g!.restart();
      break;
    case "launch":
      g!.launch();
      break;
    case "startLevel":
      resume();
      break;
    case "retryTraining":
      resume();
      g!.retryTraining();
      break;
    case "next":
      g!.next();
      break;
    case "skip":
      resume();
      g!.next(true);
      break;
    case "advance":
      if ($("#skip")) g!.skip = $<HTMLInputElement>("#skip").checked;
      resume();
      g!.proceed();
      break;
    case "photo": {
      const photo = g!.photos[+b];
      if (!photo) return;
      g!.pause();
      paused = true;
      modal(
        preview(g!.s).faces[+b].name,
        `<img class="enlarged" alt="Captured view" src="${photo.url}"><p>${g!.s.scores[+b]} pts</p>`,
        g!.s.status === "flying" ? "resume" : "results",
      );
      break;
    }
    case "results":
      results();
      break;
    case "details":
      details();
      break;
    case "zoom":
      g!.toggleZoom();
      break;
    case "view":
      g!.setView(b as "radial" | "cross" | "perspective");
      break;
    case "full":
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (document.fullscreenEnabled)
        await document.documentElement.requestFullscreen();
      break;
    case "sound":
      prefs.mute = !prefs.mute;
      updatePrefs();
      all("[data-a=sound]").forEach((el) => {
        el.innerHTML = icon(prefs.mute ? "volume-x" : "volume-2");
        el.title = prefs.mute ? "Unmute" : "Mute";
        el.setAttribute("aria-label", el.title);
      });
      icons();
      break;
    case "share":
      await share(
        "I scored " + g!.s.total + " in Orbital Pursuit! " + location.origin,
      );
      break;
    case "bind":
      bind(b as "keys" | "pad", +c);
      break;
    case "defaults":
      Object.assign(prefs, structuredClone(defaults));
      updatePrefs();
      settings();
      break;
    case "login":
      auth(await api.login());
      break;
    case "logout":
      await api.logout();
      me = null;
      save("signedIn", false);
      board = "";
      navigate("home");
      break;
    case "addKey":
      auth(await api.addPasskey());
      break;
    case "removeKey":
      await api.removePasskey(b);
      me = await api.me();
      profile();
      break;
    case "code":
      showCode((await api.resetCode()).recoveryCode);
      break;
    case "copy":
      await navigator.clipboard.writeText($("dialog pre").textContent!);
      toast("Copied");
      break;
    case "downloadCode": {
      const code = $("dialog pre").textContent!;
      const url = URL.createObjectURL(
        new Blob([code], { type: "text/plain;charset=utf-8" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = `Orbital Pursuit - ${me!.callsign} - Account Recovery Code.txt`;
      link.click();
      // Allow the browser to begin the download before releasing the blob.
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      break;
    }
    case "delete":
      confirmChoice(
        "Delete account?",
        "Your scores, profile, passkeys and owned competitions will be removed permanently.",
        "deleteNow",
      );
      break;
    case "deleteNow":
      await api.deleteAccount();
      save(
        "queue",
        read<Pending[]>("queue", []).filter((p) => p.owner !== me?.callsign),
      );
      me = null;
      save("signedIn", false);
      board = "";
      navigate("home");
      break;
    case "retryScores":
      await sendPending();
      profile();
      break;
    case "refreshRanks":
      await refreshBoard();
      break;
    case "board":
      board = b;
      navigate(current() === "display" ? "display" : "leaderboard");
      break;
    case "limit":
      limit = +b;
      ranks(current() === "display");
      break;
    case "shareRoom":
      await share(location.origin + "/join/" + b);
      break;
    case "confirmRoom":
      confirmChoice(
        "Confirm change",
        b === "delete"
          ? "Permanently delete this competition?"
          : b === "remove"
            ? "Remove " + d + "?"
            : "Leave this competition?",
        action.replace("confirmRoom", "manage"),
      );
      break;
    case "manage":
      await api.roomAction(c, b as Parameters<typeof api.roomAction>[1], d);
      close();
      board = "";
      me = await api.me();
      rooms();
      break;
  }
}
function error(e: unknown) {
  if ((e as Error)?.name !== "AbortError")
    toast(e instanceof Error ? e.message : "Service unavailable");
}
function dispatch(a: string) {
  void run(a).catch(error);
}
document.addEventListener("click", async (e) => {
  const button = (e.target as HTMLElement).closest<HTMLButtonElement>(
    "button[data-a]",
  );
  if (!button || button.disabled) return;
  unlock();
  button.disabled = true;
  try {
    await run(button.dataset.a!);
  } catch (err) {
    error(err);
  } finally {
    button.disabled = false;
  }
});
document.addEventListener("submit", async (e) => {
  e.preventDefault();
  unlock();
  const form = e.target as HTMLFormElement,
    fd = new FormData(form),
    callsign = String(fd.get("callsign")).trim(),
    code = String(fd.get("code")).trim().toUpperCase();
  const button = form.querySelector("button")!;
  button.disabled = true;
  try {
    switch (form.id) {
      case "register":
        auth(await api.register(callsign));
        break;
      case "recover":
        auth(await api.recover(callsign, String(fd.get("code")).trim()));
        break;
      case "joinRoom":
        await api.joinRoom(code);
        invite = "";
        me = await api.me();
        navigate("rooms", true);
        break;
      case "createRoom":
        await api.createRoom(String(fd.get("name")).trim());
        me = await api.me();
        rooms();
        break;
    }
  } catch (err) {
    error(err);
  } finally {
    button.disabled = false;
  }
});
const back = () => {
  if (binding) return;
  if (dialog.open) {
    if (game?.s.status !== "flying" && game) results();
    else {
      const action = $("dialog .dialogTitle button")?.dataset.a;
      if (action) dispatch(action);
    }
  } else if (game) pause();
  else if (isSettingsPage(current())) navigate("settings");
  else if (current() !== "home") navigate("home");
};
dialog.oncancel = (e) => {
  e.preventDefault();
  back();
};
addEventListener("popstate", () => {
  if (game && game.s.status === "flying") {
    history.pushState({}, "", "/play");
    pause();
  } else {
    app.classList.remove("paused");
    navigate(current(), true);
  }
});
function suspend() {
  if (game && !paused && game.s.status === "flying") pause();
  release();
}
addEventListener("blur", suspend);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) suspend();
});
document.addEventListener("webglcontextlost", suspend, true);
addEventListener("orientationchange", release);
addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !dialog.open && !game && !binding) back();
  if (e.key === "Tab" && game && !dialog.open) pause();
});
const poll = initInput(
  () => !!game && !dialog.open && game.s.status === "flying",
  () => game?.launch(),
  (n) => {
    unlock();
    if (n === 8) back();
    else if (game) {
      if (n === 6) game.shoot();
      if (n === 7) game.toggleZoom();
      if (n === 9 && game.tutorial) game.next();
      if (n === 10) dispatch("full");
    }
  },
  (assigned) => {
    if (assigned && $(".keyBindings")) {
      $("#toast").classList.remove("visible");
      const top = dialog.open ? dialog.scrollTop : window.scrollY;
      updatePrefs();
      settings("settings-bindings");
      if (dialog.open) dialog.scrollTop = top;
      else window.scrollTo(0, top);
    } else if (game) game.inputChange();
    if ($("#device")) {
      $("#device").innerHTML = inputIcon() + " " + device;
      icons();
    }
  },
);
let last = 0;
function loop(t: number) {
  requestAnimationFrame(loop);
  poll();
  if (game) game.frame(t);
  if (hero && t - last > 33) {
    hero.hero(prefs.reduced ? 0 : t / 1000);
    last = t;
  }
}
async function boot() {
  const params = new URLSearchParams(location.search);
  board = params.get("room") ?? "";
  if (params.get("limit") === "100") limit = 100;
  apply();
  if (current() === "home") home();
  requestAnimationFrame(loop);
  try {
    if (read("signedIn", false)) {
      me = await api.me();
      if (!me) save("signedIn", false);
    }
    online = navigator.onLine;
    loadPrefs();
  } catch {
    online = false;
  }
  ready = true;
  if (!game) {
    if (current() === "home" && !me && $("#serv"))
      $("#serv").textContent = online ? "Online" : "Local mode";
    else navigate(current(), true);
  }
  void sendPending();
  if (import.meta.env.PROD && "serviceWorker" in navigator)
    navigator.serviceWorker.register("/sw.js").catch(() => {});
}
void boot();
