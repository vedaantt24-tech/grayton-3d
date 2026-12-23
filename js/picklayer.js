// Invisible 3D layer over the Blender renders. Same tower geometry and camera as the render,
// so hovering a tower highlights the exact floor in the photo. Tiny: ~100 floor rings, no textures.
import * as THREE from 'three';
import { WINGS, FLOOR_H, LOBBY_H } from './data.js';

const TOWER_R = 32, SWIRL = THREE.MathUtils.degToRad(28), TWIST = THREE.MathUtils.degToRad(1.05);
const PET_L = 20, PET_W = 10.5, N = 72;

export const floorBase = (i) => (i === 0 ? 0 : LOBBY_H + (i - 1) * FLOOR_H);
export const floorH = (i) => (i === 0 ? LOBBY_H : FLOOR_H);

function petal(i, n) {
  const s = 1 + 0.075 * Math.sin(Math.PI * Math.min(1, i / Math.max(1, n - 1)));
  const rot = i * TWIST, c = Math.cos(rot), sn = Math.sin(rot);
  const out = [];
  for (let k = 0; k < N; k++) {
    const t = (k / N) * Math.PI * 2;
    const x = PET_L * s * Math.cos(t), z = PET_W * s * Math.sin(t) * (1 - 0.3 * Math.cos(t));
    out.push([x * c - z * sn, x * sn + z * c]);
  }
  return out;
}

function toWorld(wi, pts, scale = 1) {
  const th = THREE.MathUtils.degToRad(WINGS[wi].angleDeg);
  const cx = Math.cos(th) * TOWER_R, cz = Math.sin(th) * TOWER_R;
  const phi = -(th + SWIRL) - Math.PI / 2, c = Math.cos(phi), s = Math.sin(phi);
  return pts.map(([x, z]) => [cx + (x * c + z * s) * scale, cz + (-x * s + z * c) * scale]);
}

function ringGeo(pts, y0, y1) {
  const pos = [];
  for (let i = 0; i < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % pts.length];
    pos.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y0, az, bx, y1, bz, ax, y1, az);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

function lineLoop(pts, y) {
  const g = new THREE.BufferGeometry().setFromPoints(pts.concat([pts[0]]).map(([x, z]) => new THREE.Vector3(x, y, z)));
  return g;
}

export class PickLayer {
  constructor(canvas) {
    const isMobile = typeof matchMedia === 'function' && matchMedia('(max-width: 980px), (pointer: coarse)').matches;
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: !isMobile, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, isMobile ? 1 : 1.25));
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 16 / 9, 1, 5000);
    this.ray = new THREE.Raycaster();
    this.towers = [];
    const occ = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
    WINGS.forEach((w, wi) => {
      const geos = [];
      for (let i = 0; i < w.floors; i++) geos.push(ringGeo(toWorld(wi, petal(i, w.floors)), floorBase(i) - 0.55, floorBase(i) + floorH(i) - 0.55));
      const merged = mergeSimple(geos);
      const m = new THREE.Mesh(merged, occ);
      m.renderOrder = 0;
      m.userData.wing = wi;
      this.scene.add(m);
      this.towers.push(m);
    });
    this.hi = new THREE.Group();
    this.scene.add(this.hi);
    this.fill = new THREE.MeshBasicMaterial({ color: '#f1cf8f', transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    this.line = new THREE.LineBasicMaterial({ color: '#ffe2ad', transparent: true, opacity: 0.95 });
    this.selFill = new THREE.MeshBasicMaterial({ color: '#e2b874', transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    this.enabled = false;
    this._lastW = 0;
    this._lastH = 0;
  }

  _clearHi() {
    for (const child of this.hi.children) {
      if (child.geometry) child.geometry.dispose();
    }
    this.hi.clear();
  }

  setCamera(info, w, h) {
    const rw = Math.round(w), rh = Math.round(h);
    if (rw !== this._lastW || rh !== this._lastH) {
      this.renderer.setSize(rw, rh, false);
      this._lastW = rw; this._lastH = rh;
    }
    const c = this.camera;
    c.fov = info.vfov; c.aspect = info.aspect || 16 / 9;
    c.position.fromArray(info.position);
    c.up.fromArray(info.up || [0, 1, 0]);
    c.lookAt(new THREE.Vector3().fromArray(info.target));
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    this.render();
  }

  pick(nx, ny) { // normalised device coords
    this.ray.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const hit = this.ray.intersectObjects(this.towers, false)[0];
    if (!hit) return null;
    const wi = hit.object.userData.wing;
    let f = 0;
    for (let i = 0; i < WINGS[wi].floors; i++) if (hit.point.y >= floorBase(i) - 0.55) f = i;
    return { wing: wi, floor: f };
  }

  highlight(sel, hover, doRender = true) {
    this._clearHi();
    const add = (s, mat) => {
      if (!s) return;
      const n = WINGS[s.wing].floors;
      const pts = toWorld(s.wing, petal(s.floor, n), 1.0);
      const big = pts.map(([x, z]) => [x, z]);
      const y0 = floorBase(s.floor) - 0.55, y1 = floorBase(s.floor) + floorH(s.floor) - 0.55;
      const m = new THREE.Mesh(ringGeo(scaleAbout(big, 1.02, s.wing), y0, y1), mat); m.renderOrder = 2; this.hi.add(m);
      for (const y of [y0, y1]) { const l = new THREE.Line(lineLoop(scaleAbout(big, 1.025, s.wing), y), this.line); l.renderOrder = 3; this.hi.add(l); }
    };
    add(sel, this.selFill);
    if (!sel || !hover || sel.wing !== hover.wing || sel.floor !== hover.floor) add(hover, this.fill);
    if (doRender) this.render();
  }

  project(p) { // three coords -> [0..1, 0..1, visible]
    const w = new THREE.Vector3(...p);
    const d = w.clone().sub(this.camera.position);
    this.ray.set(this.camera.position, d.clone().normalize());
    const hit = this.ray.intersectObjects(this.towers, false)[0];
    const occluded = hit && hit.distance < d.length() - 1;
    const v = w.project(this.camera);
    return [v.x * 0.5 + 0.5, -v.y * 0.5 + 0.5, v.z < 1 && !occluded];
  }

  render() { this.renderer.render(this.scene, this.camera); }
}

function scaleAbout(pts, s, wi) {
  const th = THREE.MathUtils.degToRad(WINGS[wi].angleDeg);
  const cx = Math.cos(th) * TOWER_R, cz = Math.sin(th) * TOWER_R;
  return pts.map(([x, z]) => [cx + (x - cx) * s, cz + (z - cz) * s]);
}

function mergeSimple(geos) {
  const all = [];
  for (const g of geos) all.push(...g.attributes.position.array);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(all, 3));
  g.computeBoundingSphere();
  return g;
}
