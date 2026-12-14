import {
  createCampaign,
  step,
  preview,
  advance,
  reset,
  finishMission,
  canFinishMission,
  record,
  Keys,
  LEVELS,
  HZ,
  TIME_SCALE,
  missionTicks,
  type State,
  type Replay,
} from "../../../packages/simulation";
import { Renderer } from "./render";
import {
  $,
  all,
  app,
  btn,
  ib,
  icon,
  icons,
  prefs,
  pretty,
  toast,
  esc,
  dialog,
} from "./base";
import {
  device,
  hint,
  pressed,
  takePulses,
  release,
  touch,
  vibrate,
} from "./input";
import { sound, play } from "./audio";

type View = "radial" | "cross" | "perspective";
const names = {
  radial: "Radial / In-track",
  cross: "In-track / Cross-track",
  perspective: "Perspective",
};
const grade = { red: "Invalid", yellow: "Valid", green: "Optimal" };
const instructions = [
  [
    [
      "Set your orbit",
      "Hold Right to stretch the dotted path left. Release when the bar fills.",
    ],
    [
      "Coast",
      "Coast along the dotted path. Hold Left to close the loop, then keep holding to stretch it right.",
    ],
    [
      "Photograph the target",
      "Inside the blue 50 km ring, align with the sun. Green is optimal. Yellow counts too. Take a photo.",
    ],
  ],
  [
    [
      "Closing distance",
      "Hold Right for about a second, then coast toward the target. It moves once at 40 km.",
    ],
    [
      "Adjust your orbit",
      "The pink path shows the target’s new orbit. Adjust your cyan path to follow it. Stay outside the red circle.",
    ],
    [
      "Improve a photo",
      "Look for positive numbers by the target. Each shows extra points. Try a capture.",
    ],
  ],
  [
    [
      "Out of the plane",
      "Hold either cross-track thruster to leave the orbital plane.",
    ],
    [
      "It swings back",
      "Release both cross-track thrusters. The corkscrew carries you through the plane.",
    ],
    [
      "Close the distance",
      "Use an in-plane thruster. Watch both projections for the red boundary.",
    ],
  ],
  [
    [
      "Evasive target",
      "Hold Right for about a second, then coast. At 40 km the target moves once across all three axes.",
    ],
    [
      "Correct across planes",
      "Use a cross-track thruster to change your approach.",
    ],
    [
      "Catch the light",
      "Time a shot with the sun. Catch Near Left or Near Right at full light for 25 extra points each.",
    ],
  ],
];
function blocks(n: number) {
  return `<span class="blocks">${"<i></i>".repeat(n)}</span>`;
}
function setText(id: string, t: string) {
  const el = document.getElementById(id);
  if (el && el.textContent !== t) el.textContent = t;
}
function instrument(id: string, title: string, n = 0) {
  return `<div class="metric"><label>${title}</label><strong id="${id}"></strong><div id="${id}bar">${n ? blocks(n) : '<span class="bar"><i></i></span>'}<small></small></div></div>`;
}
function map(view: View) {
  return `<div class="view" data-view="${view}"><label>${names[view]}</label><canvas aria-label="${names[view]}"></canvas></div>`;
}
function plot(id: string, title: string) {
  return `<section class="plot"><h3>${title}<b id="${id}now"></b></h3><canvas id="${id}"></canvas></section>`;
}
function control(i: number, k: string) {
  return `<button data-input="${i}" aria-label="${i === 2 ? "Speed up" : i === 3 ? "Slow down" : k}">${k}</button>`;
}
export function skipBox(skip = false) {
  return `<label class="check"><input type="checkbox" id="skip" ${skip ? "checked" : ""}>Skip tutorials</label>`;
}
export class Flight {
  s = createCampaign();
  log: Replay = [];
  renderer!: Renderer;
  tutorial = false;
  skip = false;
  photos: { url: string; quality: string }[] = [];
  private saved!: State;
  private objective = 0;
  private progress = 0;

  private waiting = true;
  private prevTime = 0;
  private accumulator = 0;
  private shots = 0;
  private auto = true;
  private graph: number[][] = [];
  private maps: { canvas: HTMLCanvasElement; view: View }[] = [];
  private lastUi = 0;
  private lastFrame = -1;
  constructor(
    skip: boolean,
    public ranked: boolean,
    private onFinish: () => void,
    private onTutorialEnd: () => void,
  ) {
    this.skip = skip;
    this.begin();
  }
  begin() {
    this.tutorial = !this.skip && this.s.attempt === 1;
    if (this.tutorial) {
      this.saved = this.s;
      this.s = createCampaign(this.s.level);
    }
    this.objective = 0;
    this.setup();
  }
  private setup() {
    release();
    this.waiting = true;
    this.prevTime = 0;
    this.lastUi = 0;
    this.lastFrame = -1;
    this.accumulator = 0;
    this.shots = 0;
    this.photos = [];
    this.auto = true;
    this.graph = [];
    this.progress = 0;
    const s = this.s,
      is3 = s.level >= 3;
    if (this.renderer) this.renderer.dispose();
    app.innerHTML = `<main class="flight ${is3 ? "three" : ""}">
 <header class="fhead"><div><img src="/orbit.svg" alt=""><b>ORBITAL PURSUIT</b><span class="divider"></span><b>LVL 0${s.level}</b><span class="lvname">${LEVELS[s.level - 1].name}</span></div>
 <div><span id="attempt">${this.tutorial ? "Training" : "Attempt " + s.attempt + "/3"}</span><span class="lvname">${this.ranked ? "Ranked" : "Guest"} · ${TIME_SCALE}×</span>${ib("details", "Telemetry and photos", "chart-line")}${ib("pause", "Pause", "pause")}</div></header>
 <section class="maps">${is3 ? map("perspective") + map("radial") + map("cross") : map("radial")}
 ${
   is3
     ? '<div class="views">' +
       Object.entries(names)
         .map(([k, v]) => btn("view:" + k, v))
         .join("") +
       "</div>"
     : ""
 }
 <button id="launch" data-a="launch"></button>
 <div id="lesson" ${this.tutorial ? "" : "hidden"}></div></section>
 <section class="cam"><h3>Camera ${btn("zoom", "Auto zoom", "focus", "zoom")}</h3><div id="grade"></div>
 <div class="feed"><div id="sensor"></div><canvas aria-label="Camera feed" id="camera"></canvas></div></section>
 <section class="objectives"><h3>Mission objectives</h3>${this.tutorial ? "" : btn("finishMission", "Finish mission", "check", "mission-action") + btn("reset", "Reset level", "rotate-ccw", "mission-action reset")}
 <div class="metrics">${instrument("faces", "Photos · " + s.scores.length + " faces", s.scores.length)}
 ${instrument("shots", "Camera · 10 shots", 10)}
 ${instrument("fuel", "Fuel budget · 300 m/s")}
 ${instrument("time", "Time limit · 12 h")}
 ${instrument("score", "Score · 500 pts possible")}</div></section>
 <section class="photos"><h3>Mission photos</h3><div id="gallery"></div></section>
 <div class="bottom"><section class="mini"><h3>Leaderboard</h3><div id="miniRanks">${this.ranked ? "Connecting…" : "Guest play · local scores"}</div></section>
 ${plot("range", "Range")}${plot("cats", "CATS")}
 <section class="hints"><h3>Controls</h3><div id="bindings"></div></section></div>
 <div class="touch"><div class="dpad">${["←", "→", "↑", "↓"].map((k, i) => control(i, k)).join("")}</div><div class="shoot">${is3 ? control(4, "Q") + control(5, "E") : ""}<button data-input="6" aria-label="Capture">${icon("camera")} Capture</button></div></div>
 </main>`;
    this.maps = all("[data-view]").map((el) => ({
      canvas: el.querySelector("canvas")!,
      view: el.dataset.view as View,
    }));
    this.renderer = new Renderer($("#camera"));
    $("#score").setAttribute("role", "status");
    this.setView(is3 ? "perspective" : "radial");
    this.gallery();
    this.inputChange();
    this.update();
    icons();
    if (this.ranked) window.dispatchEvent(new Event("rankrefresh"));
  }
  setView(view: View) {
    for (const m of this.maps)
      m.canvas.parentElement!.classList.toggle("primary", m.view === view);
    all(".views button").forEach((b) =>
      b.classList.toggle("on", b.dataset.a === "view:" + view),
    );
    this.lastFrame = -1;
  }
  launch() {
    if (!this.waiting || dialog.open || this.s.status !== "flying") return;
    this.waiting = false;
    $("#launch").hidden = true;
  }
  retryTraining() {
    if (!this.tutorial || this.s.status === "flying") return;
    this.s = createCampaign(this.saved.level);
    this.objective = 0;
    this.setup();
  }
  inputChange() {
    setText(
      "launch",
      touch()
        ? "Tap to move"
        : device === "gamepad"
          ? "Press a button to move"
          : "Press any key to move",
    );
    $(".flight")?.classList.toggle("touching", touch());
    if (!$("#bindings")) return;
    $("#bindings").innerHTML =
      `<div>${[0, 1, 2, 3, ...(this.s.level > 2 ? [4, 5] : [])].map((i) => `<kbd data-held="${i}">${esc(hint(i))}</kbd>`).join("")}</div>↑ Speed up · ↓ Slow down <br><kbd>${esc(hint(6))}</kbd> Take photo <p>Release to coast. Use short burns.</p>`;
    if (this.tutorial) this.lesson();
  }
  private lesson() {
    const [title, body] = instructions[this.s.level - 1][this.objective];
    const key =
      this.objective === 2 && this.s.level !== 3
        ? hint(6)
        : this.s.level > 2 &&
            (this.s.level === 3 ? this.objective !== 2 : this.objective === 1)
          ? hint(4) + " / " + hint(5)
          : this.s.level === 1 && this.objective === 0
            ? hint(1)
            : "";
    $("#lesson").innerHTML =
      `<label>Training &nbsp; ${this.objective + 1} / 3</label><b>${title}</b><p>${esc(body)} ${key ? "<kbd>" + esc(key) + "</kbd>" : ""}</p><div class="bar"><i></i></div><div>${btn("skip", "Skip tutorial")}${btn("next", "Next ›")}</div>`;
  }
  next(skip = false) {
    if (!this.tutorial) return;
    play("tutorial-step");
    if (skip || ++this.objective >= 3) {
      this.tutorial = false;
      this.s = this.saved;
      this.pause();
      this.setup();
      this.onTutorialEnd();
      return;
    }
    this.progress = 0;
    this.lesson();
  }
  private train(mask: number, success: boolean) {
    // A failed attempt must not be hidden by a simultaneous lesson advance.
    if (this.s.status === "retry" || this.s.status === "over") {
      this.end();
      return;
    }
    const i = this.objective,
      l = this.s.level;

    const lateral = !!(mask & Keys.Left) !== !!(mask & Keys.Right);
    const speed = !!(mask & Keys.Up) !== !!(mask & Keys.Down);
    const burn = lateral || speed;
    const cross = !!(mask & Keys.Q) !== !!(mask & Keys.E);
    const evasion = this.s.evasionTick;
    if (i === 0 && (l === 2 || l === 4)) {
      this.progress = evasion
        ? 1
        : Math.min(0.98, Math.max(0, (106 - preview(this.s).range) / 66));
    } else {
      const pass =
        l === 1
          ? [lateral && !!(mask & Keys.Right), !(mask & 15), success]
          : l === 2
            ? [evasion, burn, success]
            : l === 3
              ? [cross, !(mask & 48), burn]
              : [evasion, cross, success];
      if (pass[i])
        this.progress +=
          success && i === 2
            ? 1
            : 1 /
              (i === 1 && (l === 1 || l === 3)
                ? 135
                : l === 1 && i === 0
                  ? 80
                  : 21);
    }
    const bar = $("#lesson i");
    if (bar) bar.style.width = Math.min(100, this.progress * 100) + "%";
    if (this.s.status !== "flying") this.next(true);
    else if (this.progress >= 0.9999) this.next();
  }
  toggleZoom() {
    this.auto = !this.auto;
    $(".zoom").innerHTML = icon("focus") + (this.auto ? "Auto zoom" : "Static");
    icons();
    this.lastFrame = -1;
  }
  shoot() {
    if (this.s.status === "flying") this.shots++;
  }
  get canFinish() {
    return !this.tutorial && canFinishMission(this.s);
  }
  finishEarly() {
    if (this.tutorial || !finishMission(this.s)) return;
    record(this.log, Keys.Finish);
    this.end();
  }
  restart() {
    if (this.tutorial) return;
    record(this.log, Keys.Reset);
    reset(this.s);
    this.end();
  }
  proceed() {
    if (!["retry", "cleared"].includes(this.s.status)) return;
    record(this.log, Keys.Advance);
    advance(this.s);
    this.begin();
  }
  private end() {
    release();
    sound(false, false);
    this.update();
    play(
      this.s.reason.includes("hard") || this.s.reason.includes("Hard")
        ? "hard-deck"
        : this.s.status === "cleared" || this.s.status === "won"
          ? "mission-complete"
          : "photo-invalid",
    );
    this.onFinish();
  }
  pause() {
    this.shots = 0;
    this.prevTime = 0;
    release();
    sound(false, false);
  }
  dispose() {
    this.pause();
    this.renderer.dispose();
  }
  private capture() {
    const v = preview(this.s);
    play("shutter");
    vibrate();
    this.renderer.capture(this.s.tick, v.gain);
    if (v.gain) {
      this.renderer.frame(this.s, this.auto, prefs.quality, []);
      const url = this.renderer.snapshot();
      v.faces.forEach((f, i) => {
        if (f.baseGain) this.photos[i] = { url, quality: f.quality };
      });
    }
    if (!v.gain || !prefs.fx || prefs.reduced)
      toast(
        v.quality === "red"
          ? "Invalid shot · exposure used"
          : v.gain
            ? "Photo saved · +" + v.gain + " pts"
            : "No improvement",
      );
    if (v.gain || v.quality === "red")
      setTimeout(() => play(v.gain ? "photo-improved" : "photo-invalid"), 180);
    return this.s.level === 2 ? v.gain > 0 : v.quality !== "red";
  }
  gallery() {
    $("#gallery").innerHTML = this.galleryHTML();
  }
  galleryHTML() {
    return preview(this.s)
      .faces.map((f, i) => {
        const img = this.photos[i];
        const base = f.baseMax;
        const saved = this.s.scores[i];
        const bonus = this.s.faceBonuses[i];
        return `<button class="thumb ${img?.quality ?? ""}" data-a="photo:${i}" ${img ? "" : "disabled"}><span>${img ? `<img alt="${f.name}" src="${img.url}">` : ""}<i style="height:${((saved - bonus) * 100) / base}%"></i></span><small>${f.name} <b>${saved - bonus}/${base}${bonus ? " +" + bonus : ""}</b></small></button>`;
      })
      .join("");
  }
  frame(t: number) {
    if (dialog.open || this.s.status !== "flying") {
      this.prevTime = 0;
      return;
    }
    const mask = pressed() & (this.s.level > 2 ? 63 : 15);
    const delta = this.prevTime ? Math.min(t - this.prevTime, 150) : 0;
    this.prevTime = t;
    this.accumulator += (delta * HZ) / 1000;
    while (this.accumulator >= 1 - 1e-7) {
      this.accumulator--;
      const snap = this.shots > 0;
      const input = this.waiting
        ? Keys.Wait
        : mask |
          (takePulses() & (this.s.level > 2 ? 63 : 15)) |
          (snap ? Keys.Shot : 0);
      if (snap) this.shots--;
      const successfulShot = snap && this.capture();
      const evaded = this.s.evasionTick;
      if (!this.tutorial) record(this.log, input);
      step(this.s, input);
      if (!evaded && this.s.evasionTick)
        toast("Target maneuver · follow the pink path");
      if (snap) {
        this.gallery();
        this.update();
      }
      if (this.tutorial && !this.waiting) {
        const before = this.s;
        this.train(input, successfulShot);
        if (before !== this.s || this.s.status !== "flying") return;
      } else if (this.s.status !== "flying") {
        this.end();
        return;
      }
      if (this.s.tick % 30 === 0) {
        const v = preview(this.s);
        this.graph.push([this.s.tick / missionTicks, v.range, v.cats]);
      }
    }
    sound(true, !!mask);
    if (this.lastFrame !== this.s.tick) {
      const displayed = this.renderer.frame(
        this.s,
        this.auto,
        prefs.quality,
        this.maps.filter((m) => m.canvas.clientWidth),
        mask,
        prefs.assist,
      );
      // The banner and the map must quote the same shot, even between chart updates.
      this.updateGrade(displayed);
      this.lastFrame = this.s.tick;
    }
    if (t - this.lastUi >= 50) {
      this.lastUi = t;
      this.update();
    }
    for (const el of all("[data-input],[data-held]"))
      el.classList.toggle(
        "lit",
        !!(mask & (1 << Number(el.dataset.input ?? el.dataset.held))),
      );
  }
  private updateGrade(p: ReturnType<typeof preview>) {
    $("#grade").className = p.quality;
    const message =
      p.range > 50
        ? "Too far · 50 km max"
        : p.quality === "red"
          ? "Check illumination"
          : p.gain
            ? "+" + p.gain + " pts"
            : "No improvement";
    setText("grade", grade[p.quality] + " shot  ·  " + message);
  }
  private update() {
    const s = this.s,
      p = preview(s),
      count = s.scores.filter(Boolean).length;
    const finishButton = $<HTMLButtonElement>(
      ".objectives [data-a=finishMission]",
    );
    if (finishButton) {
      finishButton.disabled = !this.canFinish;
      finishButton.title = this.canFinish
        ? "Keep your best photos and end this mission"
        : "Capture every face to finish early";
    }
    const info = (id: string, val: string, percent: number, sub: string) => {
      setText(id, val);
      const bar = $("#" + id + "bar");
      bar.querySelector("small")!.textContent = sub;
      if (id === "faces" || id === "shots")
        bar
          .querySelectorAll("i")
          .forEach((el, i) => el.classList.toggle("filled", i < percent));
      else bar.querySelector("i")!.style.width = Math.max(0, percent) + "%";
    };
    info(
      "faces",
      count + "/" + s.scores.length + " captured",
      count,
      s.scores.length - count + " remaining",
    );
    info("shots", s.shots + "/10 shots", s.shots, s.shots + " shots taken");
    info(
      "time",
      pretty(s.secondsLeft),
      s.secondsLeft / 432,
      Math.floor(100 - s.secondsLeft / 432) + "% used",
    );
    info(
      "fuel",
      Math.ceil(s.fuel) + " m/s",
      s.fuel / 3,
      Math.floor(100 - s.fuel / 3) + "% burned",
    );
    info(
      "score",
      s.score -
        s.difficultyBonus +
        " pts" +
        (s.difficultyBonus ? " +" + s.difficultyBonus + " bonus" : ""),
      (s.score - s.difficultyBonus) / 5,
      "Σ " + s.total,
    );
    if (this.lastFrame !== this.s.tick) this.updateGrade(p);
    const { fov, res, imageSize, zoom } = this.renderer.telemetry(
      p.range,
      this.auto,
    );

    $("#sensor").innerHTML =
      `<span>Range<b>${p.range.toFixed(1)} km</b></span><span>CATS<b>${p.cats.toFixed(1)}°</b></span><span>Zoom<b>×${zoom.toFixed(1)}</b></span><span>FOV<b>${fov.toFixed(4)}°</b></span><span>Sensor<b>1280 × 960</b></span><span>At target<b>${res.toFixed(3)} m/px</b></span><span>Image size<b>${imageSize} px</b></span>`;
    setText("rangenow", p.range.toFixed(1) + " km");
    setText("catsnow", Math.round(p.cats) + "°");
    this.drawGraph($("#range"), 1);
    this.drawGraph($("#cats"), 2);
  }
  drawGraph(canvas: HTMLCanvasElement, index: number) {
    if (!canvas?.clientWidth) return;
    const w = (canvas.width = canvas.clientWidth * 2),
      h = (canvas.height = canvas.clientHeight * 2);
    const g = canvas.getContext("2d")!,
      max =
        index === 1 ? Math.max(150, ...this.graph.map((row) => row[1])) : 180;
    const y = (n: number) => 10 + (1 - n / max) * (h - 48);
    g.font = "19px monospace";
    g.fillStyle = "#9bbcd6";
    for (let i = 0; i <= 3; i++) {
      g.fillText(i * 4 + "h", 10 + (i * (w - 60)) / 3, h - 5);
      g.fillStyle = "#214565";
      g.fillRect(0, y((max * i) / 3), w, 1);
      g.fillStyle = "#9bbcd6";
    }
    for (const v of index === 1 ? [10, 50] : [60]) {
      g.fillStyle = v === 10 ? "#ff7788" : "#a9bbcc";
      for (let i = 0; i < w; i += 9) g.fillRect(i, y(v), 5, 1);
      g.fillText(v + (index === 1 ? " km" : "°"), w - 80, y(v) - 4);
    }
    g.strokeStyle = "#46efff";
    g.lineWidth = 3;
    g.beginPath();
    this.graph.forEach((row) => g.lineTo(5 + (w - 10) * row[0], y(row[index])));
    g.stroke();
  }
}
