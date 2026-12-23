// 360° viewer for the Blender equirectangular renders, with walk-to hotspots between rooms.
// Image centre = the render's "forward" (apartment facade / campus north), which maps to +X here.
import * as THREE from 'three';

export class PanoViewer {
  constructor(canvas, hotspotLayer) {
    this.canvas = canvas;
    this.layer = hotspotLayer;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(72, 1, 0.1, 100);
    this.yaw = 0; this.pitch = 0; this.vyaw = 0;
    this.tyaw = 0; this.tpitch = 0; this.tfov = 72;
    this.loader = new THREE.TextureLoader();
    this.cache = new Map();
    this.spots = [];
    this.running = false;
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(50, 96, 64), new THREE.MeshBasicMaterial({ transparent: true }));
    this.mesh.geometry.scale(-1, 1, 1);
    this.prev = new THREE.Mesh(this.mesh.geometry, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    this.prev.renderOrder = 1;
    this.scene.add(this.mesh, this.prev);
    let drag = null;
    canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => {
      if (!drag) return;
      this.tyaw -= (e.clientX - drag.x) * 0.0038 * (this.camera.fov / 72);
      this.tpitch = THREE.MathUtils.clamp(this.tpitch - (e.clientY - drag.y) * 0.0038 * (this.camera.fov / 72), -1.35, 1.35);
      drag = { x: e.clientX, y: e.clientY };
    });
    canvas.addEventListener('pointerup', () => { drag = null; });
    canvas.addEventListener('wheel', (e) => {
      this.tfov = THREE.MathUtils.clamp(this.tfov + e.deltaY * 0.045, 35, 95);
    }, { passive: true });
    addEventListener('keydown', (e) => {
      if (!this.running) return;
      if (e.code === 'ArrowLeft') this.tyaw -= 0.14;
      if (e.code === 'ArrowRight') this.tyaw += 0.14;
    });
  }

  // Sphere scaled -1 on x puts the image centre at -X; rotating it by π puts it at +X with image-right = +Z.
  async load(url) {
    if (!this.cache.has(url)) {
      this.cache.set(url, new Promise((res, rej) => this.loader.load(url, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; res(t); }, undefined, rej)));
    }
    return this.cache.get(url);
  }

  async show(url, spots = [], keepView = false, yaw = 0) {
    const tex = await this.load(url);
    // crossfade: previous texture on the overlay sphere fades out
    if (this.mesh.material.map) {
      this.prev.material.map = this.mesh.material.map; this.prev.material.opacity = 1; this.prev.material.needsUpdate = true;
      this.fadeT = performance.now();
    }
    this.mesh.material.map = tex; this.mesh.material.needsUpdate = true;
    this.mesh.rotation.y = Math.PI; this.prev.rotation.y = Math.PI;
    if (!keepView) { this.yaw = this.tyaw = yaw; this.pitch = this.tpitch = 0.06; this._lastSig = ''; }
    this.setSpots(spots);
  }

  setSpots(spots) {
    this.spots = spots;
    this.layer.innerHTML = '';
    for (const s of spots) {
      const b = document.createElement('button');
      b.className = 'pano-spot';
      b.innerHTML = `<i></i><span>${s.label}</span>`;
      b.addEventListener('click', () => s.onClick());
      this.layer.appendChild(b);
      s.el = b;
    }
  }

  start() {
    if (this.running) return;
    this.running = true;
    const loop = () => {
      if (!this.running) return;
      this.frame();
      requestAnimationFrame(loop);
    };
    loop();
  }

  stop() { this.running = false; }

  frame() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    const dpr = this.renderer.getPixelRatio();
    const rw = Math.floor(w * dpr), rh = Math.floor(h * dpr);
    const resized = this.canvas.width !== rw || this.canvas.height !== rh;
    if (resized) { this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
    // Smooth exponential damping for butter-smooth drag and zoom
    const ease = 0.16;
    const dy = this.tyaw - this.yaw, dp = this.tpitch - this.pitch, df = this.tfov - this.camera.fov;
    if (Math.abs(dy) > 0.0001 || Math.abs(dp) > 0.0001 || Math.abs(df) > 0.01) {
      this.yaw += dy * ease;
      this.pitch += dp * ease;
      if (Math.abs(df) > 0.01) {
        this.camera.fov += df * ease;
        this.camera.updateProjectionMatrix();
      }
    } else {
      this.yaw = this.tyaw; this.pitch = this.tpitch;
    }
    const sig = `${this.yaw.toFixed(4)}|${this.pitch.toFixed(4)}|${this.camera.fov.toFixed(2)}|${rw}|${rh}`;
    if (!resized && !this.fadeT && sig === this._lastSig) return;
    this._lastSig = sig;
    const dir = new THREE.Vector3(Math.cos(this.pitch) * Math.cos(this.yaw), Math.sin(-this.pitch), Math.cos(this.pitch) * Math.sin(this.yaw));
    this.camera.lookAt(dir);
    if (this.fadeT) {
      const k = Math.min(1, (performance.now() - this.fadeT) / 600);
      this.prev.material.opacity = 1 - k;
      if (k >= 1) { this.fadeT = 0; this.prev.material.map = null; this.prev.material.opacity = 0; }
    }
    this.prev.visible = !!this.prev.material.map;
    this.renderer.render(this.scene, this.camera);
    // hotspots: direction (cos θ, y, sin θ) with θ = yaw to target
    for (const s of this.spots) {
      const v = new THREE.Vector3(Math.cos(s.yaw), s.y, Math.sin(s.yaw)).normalize().multiplyScalar(10).project(this.camera);
      const vis = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
      s.el.style.opacity = vis ? 1 : 0;
      s.el.style.pointerEvents = vis ? 'auto' : 'none';
      s.el.style.transform = `translate(${(v.x * 0.5 + 0.5) * w}px, ${(-v.y * 0.5 + 0.5) * h}px)`;
    }
  }
}
