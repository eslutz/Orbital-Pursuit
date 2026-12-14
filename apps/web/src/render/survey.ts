import {
  AmbientLight,
  CanvasTexture,
  Color,
  DirectionalLight,
  EquirectangularReflectionMapping,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  OrthographicCamera,
  PCFShadowMap,
  Scene,
  SRGBColorSpace,
  Texture,
  Vector3,
  WebGLRenderer,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import surveyor from "./surveyor.glb?url";
import { fallback } from "./fallback";
import { prefs } from "../base";

export type Quality = "auto" | "low" | "medium" | "high";
export function density(quality: Quality) {
  return (
    (prefs.resolution / 100) *
    Math.min(
      devicePixelRatio || 1,
      quality === "low"
        ? 1
        : quality === "medium"
          ? 1.35
          : quality === "high"
            ? 2
            : 1.6,
    )
  );
}

function reflection() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const pen = c.getContext("2d")!;
  const sky = pen.createLinearGradient(0, 0, 0, 256);
  sky.addColorStop(0, "#010716");
  sky.addColorStop(0.24, "#0a1635");
  sky.addColorStop(0.46, "#344461");
  sky.addColorStop(0.48, "#e6f2ff");
  sky.addColorStop(0.59, "#5790cf");
  sky.addColorStop(1, "#234778");
  pen.fillStyle = sky;
  pen.fillRect(0, 0, 512, 256);
  pen.fillStyle = "#daefff";
  pen.fillRect(112, 20, 94, 60);
  pen.fillStyle = "#f9e2bb";
  pen.fillRect(411, 79, 86, 45);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.mapping = EquirectangularReflectionMapping;
  return tex;
}

function release(body: Group) {
  const dispose = new Set<Texture>();
  body.traverse((m) => {
    if (!(m instanceof Mesh)) return;
    m.geometry.dispose();
    const mat = m.material as MeshStandardMaterial;
    if (mat.map) dispose.add(mat.map);
    if (mat.normalMap) dispose.add(mat.normalMap);
    mat.dispose();
  });
  for (const texture of dispose) {
    const image: unknown = texture.image;
    if (typeof ImageBitmap !== "undefined" && image instanceof ImageBitmap)
      image.close();
    texture.dispose();
  }
}

export type Vector = [number, number, number];
export class Survey {
  private gpu?: WebGLRenderer;
  private scene = new Scene();
  private camera = new OrthographicCamera(-1, 1, 1, -1, 0.01, 80);
  private key = new DirectionalLight("#fff2d8", 3.5);
  private sky = new HemisphereLight("#dcf2ff", "#91b8ef", 0.68);
  private bounce = new DirectionalLight("#b5eaff", 1);
  private fill = new AmbientLight("#b3d1ff", 0.18);
  private body?: Group;
  private placeholder?: CanvasTexture;
  private disposed = false;
  private lost = false;
  private last?: () => void;
  private retry = () => {
    this.lost = false;
    this.last?.();
  };
  private stop = (e: Event) => {
    e.preventDefault();
    this.lost = true;
  };

  constructor(private canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("webgl2", {
      alpha: true,
      preserveDrawingBuffer: true,
      antialias: true,
    });
    if (!ctx) return;
    this.gpu = new WebGLRenderer({
      canvas,
      context: ctx,
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
    });
    this.gpu.setClearColor(0, 0);
    this.gpu.shadowMap.type = PCFShadowMap;
    canvas.addEventListener("webglcontextlost", this.stop);
    canvas.addEventListener("webglcontextrestored", this.retry);
    this.scene.add(this.key, this.sky, this.bounce, this.fill);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(1024, 1024);
    Object.assign(this.key.shadow.camera, {
      left: -2.3,
      right: 2.3,
      top: 2.3,
      bottom: -2.3,
      far: 28,
    });
    this.key.shadow.normalBias = 0.012;
    this.key.shadow.bias = -0.00012;
    this.key.shadow.camera.updateProjectionMatrix();
    this.scene.environment = reflection();
    new GLTFLoader().load(
      surveyor,
      (gltf) => {
        const model = gltf.scene;
        if (this.disposed) {
          release(model);
          return;
        }
        model.traverse((m) => {
          if (!(m instanceof Mesh)) return;
          m.castShadow = m.receiveShadow = true;
          const mat = m.material as MeshStandardMaterial;
          if (mat.map) mat.map.anisotropy = 4;
          if (mat.name === "Blue lens") {
            mat.emissive = new Color("#0072c9");
            mat.emissiveIntensity = 0.45;
          }
        });
        this.body = model;
        this.scene.background = null;
        this.placeholder?.dispose();
        this.placeholder = undefined;
        this.scene.add(model);
        this.last?.();
      },
      undefined,
      () => {
        if (this.disposed) return;
        // The procedural sensor stays usable when a deployed asset isn't available.
        canvas.dispatchEvent(new Event("rendererror"));
      },
    );
  }

  draw(
    view: Vector,
    sun: Vector,
    scale: number,
    roll: number,
    hero: boolean,
    quality: Quality,
  ) {
    if (this.disposed || this.lost) return;
    const canvas = this.canvas,
      w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (w < 2 || h < 2) return;
    const d = Math.min(density(quality), (hero ? 1400 : 880) / Math.max(w, h));
    // At a long range the limited optical resolution shows even under auto zoom.
    const blur =
      hero || !prefs.fx
        ? 0
        : Math.round(
            Math.min(1.5, Math.max(0, Math.hypot(...view) - 50) * 0.015) * 10,
          ) / 10;
    const filter = blur ? "blur(" + blur + "px)" : "";
    if (canvas.style.filter !== filter) canvas.style.filter = filter;
    const width = Math.round(w * d),
      height = Math.round(h * d);
    const gpu = this.gpu;
    const sight = new Vector3(...view).normalize();
    if (sight.lengthSq() < 0.1) sight.z = 1;
    const light = new Vector3(...sun).normalize();
    const camera = this.camera;
    camera.position.copy(sight).multiplyScalar(12);
    camera.up.set(
      0,
      hero || Math.abs(sight.z) > 0.99 ? 1 : 0,
      hero || Math.abs(sight.z) > 0.99 ? 0 : 1,
    );
    camera.lookAt(0, 0, 0);
    camera.rotateZ(roll);
    camera.updateMatrixWorld();
    if (!gpu) {
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      fallback(canvas, camera, light, scale, hero);
      return;
    }
    this.last = () => this.draw(view, sun, scale, roll, hero, quality);
    if (canvas.width !== width || canvas.height !== height)
      gpu.setSize(width, height, false);
    if (!this.body) {
      // Render the same orthographic fallback during asset loading, including
      // the first frames of a flight started on a slow network connection.
      if (!this.placeholder) {
        this.placeholder = new CanvasTexture(document.createElement("canvas"));
        this.placeholder.colorSpace = SRGBColorSpace;
        this.scene.background = this.placeholder;
      }
      const c = this.placeholder.image as HTMLCanvasElement;
      if (c.width !== width || c.height !== height) {
        c.width = width;
        c.height = height;
      }
      fallback(c, camera, light, scale, hero);
      this.placeholder.needsUpdate = true;
      gpu.render(this.scene, camera);
      return;
    }
    const low =
      quality === "low" || (quality === "auto" && Math.min(w, h) < 135);
    const shadows = prefs.shadows && !low;
    if (gpu.shadowMap.enabled !== shadows) {
      gpu.shadowMap.enabled = shadows;
      this.body.traverse((m) => {
        if (m instanceof Mesh) m.material.needsUpdate = true;
      });
    }
    this.key.position.copy(light).multiplyScalar(9);
    this.key.intensity = hero ? 4.6 : 3.5;
    this.sky.intensity = hero ? 0.54 : 0.46;
    this.scene.environmentIntensity = hero ? 0.55 : 0.41;
    this.bounce.position.set(-3, 0.5, -1.2);
    this.bounce.intensity = hero ? 1.25 : 0.15;
    const half = 2.2 / scale / Math.min(width, height);
    Object.assign(camera, {
      left: -width * half,
      right: width * half,
      top: height * half,
      bottom: -height * half,
    });
    camera.updateProjectionMatrix();
    gpu.render(this.scene, camera);
  }

  snapshot() {
    // Keep the background opaque on export even where the sensor canvas overlays UI.
    const copy = document.createElement("canvas");
    const ratio = Math.min(
      1,
      640 / Math.max(this.canvas.width, this.canvas.height, 1),
    );
    copy.width = Math.max(1, Math.round(this.canvas.width * ratio));
    copy.height = Math.max(1, Math.round(this.canvas.height * ratio));
    const ctx = copy.getContext("2d")!;
    ctx.fillStyle = "#040813";
    ctx.fillRect(0, 0, copy.width, copy.height);
    ctx.filter = this.canvas.style.filter || "none";
    ctx.drawImage(this.canvas, 0, 0, copy.width, copy.height);
    return copy.toDataURL("image/jpeg", 0.89);
  }

  dispose() {
    this.disposed = true;
    this.last = undefined;
    this.canvas.removeEventListener("webglcontextlost", this.stop);
    this.canvas.removeEventListener("webglcontextrestored", this.retry);
    if (this.body) release(this.body);
    this.placeholder?.dispose();
    this.key.shadow.dispose();
    this.scene.environment?.dispose();
    this.gpu?.dispose();
    // Explicit teardown should never look like a GPU failure on a live page.
    queueMicrotask(() => {
      if (!this.canvas.isConnected) this.gpu?.forceContextLoss();
    });
  }
}
