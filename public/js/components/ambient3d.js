/**
 * Lightweight interactive 3D wireframe & particle ambient engine
 * rendered on the active Douyin Swipe slide backdrop.
 */

const PALETTES = {
  'sunset-road': ['#f59e0b', '#fb7185', '#fde68a'],
  'sky-flight': ['#38bdf8', '#fb923c', '#e0f2fe'],
  'terracotta-toy': ['#ea580c', '#fbbf24', '#fed7aa'],
  'coastal-pastel': ['#2dd4bf', '#fbbf24', '#fca5a5'],
  'alpine-track': ['#ef4444', '#38bdf8', '#fde047'],
  'molten-fluid': ['#f59e0b', '#2dd4bf', '#f97316'],
  'alchemy-ivory': ['#eab308', '#fb923c', '#38bdf8'],
  'canyon-speed': ['#f97316', '#facc15', '#38bdf8'],
  'voxel-arena': ['#fb7185', '#38bdf8', '#f59e0b'],
  'sand-terrarium': ['#eab308', '#34d399', '#38bdf8'],
  'star-nebula': ['#fde68a', '#bae6fd', '#f8fafc'],
  'emerald-globe': ['#34d399', '#10b981', '#93c5fd'],
  'orbital-meteor': ['#fb923c', '#f59e0b', '#60a5fa'],
  'studio-clay': ['#fb923c', '#e7e5e4', '#fcd34d'],
  'ocean-jetstream': ['#2dd4bf', '#34d399', '#facc15'],
  'chrome-gallery': ['#e5e7eb', '#fb7185', '#f59e0b']
};

// Simple icosahedron-like vertices for 3D rotating wireframe polyhedron
const PHI = (1 + Math.sqrt(5)) / 2;
const VERTS = [
  [-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0],
  [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI],
  [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1]
];
const EDGES = [
  [0,11],[0,5],[0,1],[0,7],[0,10],[1,5],[5,11],[11,10],[10,7],[7,1],
  [3,9],[3,4],[3,2],[3,6],[3,8],[4,9],[2,4],[6,2],[8,6],[9,8],
  [4,5],[9,5],[9,1],[8,1],[8,7],[6,7],[6,10],[2,10],[2,11],[4,11]
];

export class Ambient3DController {
  constructor() {
    this.canvas = null;
    this.ctx = null;
    this.rafId = 0;
    this.theme = 'sunset-road';
    this.pointerX = 0;
    this.pointerY = 0;
    this.particles = [];
    this.t = 0;
    this.onMouseMove = (e) => {
      this.pointerX = (e.clientX / window.innerWidth - 0.5) * 2;
      this.pointerY = (e.clientY / window.innerHeight - 0.5) * 2;
    };
  }

  attach(canvas, theme = 'sunset-road') {
    this.detach();
    if (!canvas) return;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.theme = theme;
    this.resize();

    this.particles = Array.from({ length: 42 }, () => ({
      x: Math.random(),
      y: Math.random(),
      z: 0.4 + Math.random() * 0.9,
      vx: (Math.random() - 0.5) * 0.0005,
      vy: (Math.random() - 0.5) * 0.0005,
      r: 1.2 + Math.random() * 2.4
    }));

    window.addEventListener('mousemove', this.onMouseMove, { passive: true });
    this.loop();
  }

  resize() {
    if (!this.canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  loop() {
    if (!this.ctx || !this.canvas) return;
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    const ctx = this.ctx;
    const palette = PALETTES[this.theme] || PALETTES['sunset-road'];

    this.t += 0.008;
    ctx.clearRect(0, 0, w, h);

    // Subtle floating particles
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      p.x = (p.x + p.vx + 1) % 1;
      p.y = (p.y + p.vy + 1) % 1;
      const px = p.x * w + this.pointerX * 18 * p.z;
      const py = p.y * h + this.pointerY * 14 * p.z;
      ctx.beginPath();
      ctx.arc(px, py, p.r, 0, Math.PI * 2);
      ctx.fillStyle = palette[i % palette.length];
      ctx.globalAlpha = 0.28 * p.z;
      ctx.fill();
    }

    // Subtle rotating 3D polyhedron silhouette on outer corners
    const cx = w * 0.14 + this.pointerX * 22;
    const cy = h * 0.24 + this.pointerY * 16;
    const scale = Math.min(w, h) * 0.12;
    const ax = this.t * 0.7 + this.pointerY * 0.4;
    const ay = this.t * 0.9 + this.pointerX * 0.5;
    const cosX = Math.cos(ax);
    const sinX = Math.sin(ax);
    const cosY = Math.cos(ay);
    const sinY = Math.sin(ay);

    const projected = VERTS.map(([x, y, z]) => {
      const x1 = x * cosY - z * sinY;
      const z1 = x * sinY + z * cosY;
      const y2 = y * cosX - z1 * sinX;
      const z2 = y * sinX + z1 * cosX;
      const persp = 4.2 / (4.2 - z2 * 0.45);
      return [cx + x1 * scale * persp, cy + y2 * scale * persp];
    });

    ctx.strokeStyle = palette[0];
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.22;
    ctx.beginPath();
    for (const [a, b] of EDGES) {
      ctx.moveTo(projected[a][0], projected[a][1]);
      ctx.lineTo(projected[b][0], projected[b][1]);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;

    this.rafId = requestAnimationFrame(() => this.loop());
  }

  detach() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    window.removeEventListener('mousemove', this.onMouseMove);
    this.canvas = null;
    this.ctx = null;
  }
}
