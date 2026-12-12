import { OrthographicCamera, Vector3 } from "three";

// A low-cost, fully local orthographic sensor for browsers without WebGL2.
// Draw only the three visible facets, using the exact sensor pose and sun.
export function fallback(
  canvas: HTMLCanvasElement,
  camera: OrthographicCamera,
  light: Vector3,
  scale: number,
  hero: boolean,
) {
  const c = canvas.getContext("2d");
  if (!c) return;
  const w = canvas.width,
    h = canvas.height,
    k = (Math.min(w, h) * scale) / 4.4;
  c.clearRect(0, 0, w, h);
  const Y = new Vector3(0, 1, 0);
  const inverse = camera.quaternion.clone().invert();
  const proj = (v: Vector3) => v.clone().applyQuaternion(inverse);
  const point = (v: Vector3) => {
    const p = proj(v);
    return [p.x * k + w / 2, h / 2 - p.y * k] as const;
  };
  const antenna = (front: boolean) => {
    for (const x of [-1, 1])
      for (const z of [-1, 1])
        for (const y of [-1, 1]) {
          const a = new Vector3(0.81 * x, y, 0.81 * z);
          const b = new Vector3(1.09 * x, y * 1.7, 1.09 * z);
          if (proj(a).z > 0 !== front) continue;
          c.lineWidth = Math.max(1, 0.023 * k);
          c.strokeStyle = "#b6cfdf";
          c.beginPath();
          c.moveTo(...point(a));
          c.lineTo(...point(b));
          c.stroke();
          c.fillStyle = "#fff";
          c.beginPath();
          c.arc(...point(b), k * 0.03, 0, Math.PI * 2);
          c.fill();
        }
  };
  antenna(false);
  for (const axis of [0, 1, 2]) {
    const n = new Vector3().setComponent(axis, 1);
    if (n.dot(camera.position) < 0) n.negate();
    if (proj(n).z < 0.001) continue;
    const right = axis === 1 ? new Vector3(1, 0, 0) : Y.clone().cross(n);
    const up = n.clone().cross(right);
    const x = proj(right),
      y = proj(up);
    c.save();
    c.setTransform(x.x * k, -x.y * k, -y.x * k, y.y * k, ...point(n));
    c.fillStyle = "#c8d8ec";
    c.fillRect(-1, -1, 2, 2);
    c.fillStyle = "#202f47";
    c.fillRect(-0.95, -0.95, 1.9, 1.9);
    if (axis !== 1) {
      c.fillStyle = "#d6972d";
      c.fillRect(-0.92, -0.92, 1.84, 0.35);
      for (let i = 0; i < 8; i++)
        for (let j = 0; j < 12; j++) {
          const a = i * 0.23 - 0.91,
            b = j * 0.12 - 0.53;
          c.fillStyle = j % 3 ? "#15408f" : "#2452ac";
          c.fillRect(a, b, 0.215, 0.108);
          c.fillStyle = "#6990de";
          c.fillRect(a + 0.101, b, 0.006, 0.108);
        }
      c.fillStyle = "#273243";
      c.fillRect(-0.39, -0.87, 0.78, 0.24);
      c.fillStyle = "#c5d0e4";
      for (let i = 0; i < 12; i++)
        c.fillRect(-0.35 + i * 0.06, -0.86, 0.021, 0.21);
    } else {
      if (n.y > 0) {
        const gold = c.createLinearGradient(-0.8, -0.8, 0.8, 0.8);
        gold.addColorStop(0, "#a96412");
        gold.addColorStop(0.58, "#ffd263");
        gold.addColorStop(1, "#c37715");
        c.fillStyle = gold;
        c.fillRect(-0.93, -0.93, 1.86, 1.86);
        c.fillStyle = "#24303e";
        c.fillRect(-0.57, -0.57, 1.14, 1.14);
      }
      const colors = ["#d4eaff", "#112448", "#3e9be0", "#082046"];
      colors.forEach((col, i) => {
        c.fillStyle = col;
        c.beginPath();
        c.arc(0, 0, (n.y > 0 ? 0.52 : 0.81) * (1 - 0.2 * i), 0, Math.PI * 2);
        c.fill();
      });
    }
    const shade = c.createLinearGradient(1, -1, -1, 1);
    shade.addColorStop(0, "#c4eaff70");
    shade.addColorStop(0.57, "#f6ffff00");
    shade.addColorStop(1, "#04112f66");
    c.fillStyle = shade;
    c.fillRect(-1, -1, 2, 2);
    c.fillStyle =
      "rgba(1,6,14," +
      Math.max(0, (hero ? 0.46 : 0.83) - 0.87 * light.dot(n)) +
      ")";
    c.fillRect(-1, -1, 2, 2);
    c.restore();
  }
  antenna(true);
}
