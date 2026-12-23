// The orrery: Montra's composites, in orbit above the galaxy.
//   an armillary sphere ... one composite (its size is the dollars held in it; the ones with a working pool ride the inner orbit)
//   moons ................. the tokens inside the open composite, with their own logos, sized by weight
//   lines to the disc ..... a moon that is a Montra launch is tied to its own community in the galaxy below
//   a ring opening out .... a mint, redeem or pool trade that just happened to that composite
import * as THREE from "three";
import type { Card, Composite } from "../sextant/quote";

type Node = { a: string; card: Card; g: THREE.Group; hoops: THREE.Mesh[]; core: THREE.Mesh; r: number; pos: THREE.Vector3; el: HTMLButtonElement; hot: number };
// moons are drawn over the scene, not in it: the bloom that makes stars glow would burn a logo to white
type Moon = { p: THREE.Vector3; size: number; el: HTMLElement; face: HTMLElement; r: number; speed: number; ph: number; tilt: number; line: THREE.Line | null; to: THREE.Vector3 | null };

const BRASS = new THREE.Color(0xc9a25e);
const FLOW_FS = `varying float vU; uniform float uT, uA; void main(){ float d = fract(vU * 3.0 - uT * 0.35); float a = (0.10 + 0.9 * smoothstep(0.75, 1.0, d)) * uA * (1.0 - vU * 0.55); gl_FragColor = vec4(vec3(0.95, 0.76, 0.42) * a, 1.0); }`;
const FLOW_VS = `attribute float u; varying float vU; void main(){ vU = u; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

export class Orrery {
  group = new THREE.Group();
  nodes: Node[] = [];
  onPick: ((a: string) => void) | null = null;
  private moons: Moon[] = [];
  private open: string | null = null;
  private show = 0; private want = 0;
  private hover: string | null = null;
  private tracks: THREE.Object3D[] = [];
  private pulses: { m: THREE.Mesh; t0: number }[] = [];
  private v = new THREE.Vector3();

  constructor(private parent: THREE.Object3D, private layer: HTMLElement, private R: number, private reduced: boolean) {
    this.group.visible = false; parent.add(this.group);
    for (const [r, y] of [[R * 0.52, 250], [R * 0.98, 170]]) {
      const pts = Array.from({ length: 257 }, (_, i) => new THREE.Vector3(Math.cos((i / 256) * Math.PI * 2) * r, y, Math.sin((i / 256) * Math.PI * 2) * r));
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: BRASS, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      this.tracks.push(l); this.group.add(l);
    }
  }

  setCards(cards: Card[]) {
    if (this.nodes.length) { for (const n of this.nodes) { const c = cards.find((x) => x.address.toLowerCase() === n.a); if (c) n.card = c; } return; }
    const list = [...cards].sort((x, y) => (y.heldUsd ?? 0) - (x.heldUsd ?? 0));
    const inner = list.filter((c) => c.pool && c.pool.premiumBps != null), outer = list.filter((c) => !inner.includes(c)).slice(0, 34);
    const hoop = new THREE.TorusGeometry(1, 0.012, 6, 96), hoopFine = new THREE.TorusGeometry(1, 0.03, 5, 48), ball = new THREE.PlaneGeometry(1, 1);
    const add = (card: Card, k: number, n: number, big: boolean) => {
      const th = (k / n) * Math.PI * 2 + (big ? Math.PI / 5 : 0.2), rad = this.R * (big ? 0.52 : 0.98);
      const pos = new THREE.Vector3(Math.cos(th) * rad, big ? 250 : 170, Math.sin(th) * rad);
      const r = big ? 34 + Math.min(34, Math.sqrt(card.heldUsd ?? 0) * 0.32) : 9 + Math.min(16, Math.sqrt(card.heldUsd ?? 0) * 0.5);
      const g = new THREE.Group(); g.position.copy(pos); g.scale.setScalar(r);
      const mat = () => new THREE.MeshBasicMaterial({ color: BRASS, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
      const hoops = Array.from({ length: big ? 4 : 2 }, (_, i) => { const m = new THREE.Mesh(big ? hoop : hoopFine, mat()); m.scale.setScalar(1 - i * 0.12); m.rotation.set(i * 1.05 + 0.4, i * 0.8, 0); g.add(m); return m; });
      const core = new THREE.Mesh(ball, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uA: { value: 0 }, uHot: { value: 0 } },
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `varying vec2 vUv; uniform float uA, uHot; void main(){ float d = length(vUv - 0.5) * 2.0; float a = exp(-d * d * 26.0) * 1.1 + exp(-d * 5.5) * 0.35; gl_FragColor = vec4(mix(vec3(1.0, 0.82, 0.5), vec3(1.0), a * 0.5) * a * smoothstep(1.0, 0.7, d) * uA * (0.8 + uHot), 1.0); }`,
      }));
      core.scale.setScalar(big ? 1.5 : 2.4); g.add(core);
      const el = document.createElement("button"); el.type = "button"; el.className = "onode" + (big ? " big" : ""); el.tabIndex = -1;
      el.innerHTML = "<b></b><i></i>"; el.firstElementChild!.textContent = card.symbol;
      el.setAttribute("aria-label", `Open the composite ${card.symbol}`);
      el.onclick = () => this.onPick?.(card.address.toLowerCase());
      el.onpointerenter = () => (this.hover = card.address.toLowerCase()); el.onpointerleave = () => (this.hover = null);
      this.layer.appendChild(el);
      this.group.add(g); this.nodes.push({ a: card.address.toLowerCase(), card, g, hoops, core, r, pos, el, hot: 0 });
    };
    inner.forEach((c, k) => add(c, k, inner.length, true)); outer.forEach((c, k) => add(c, k, outer.length, false));
  }

  setVisible(on: boolean) { this.want = on ? 1 : 0; if (on) this.group.visible = true; }
  /** Light one composite up from outside (its row in the list). */
  glow(a: string | null) { this.hover = a?.toLowerCase() ?? null; }
  /** The composite being looked at, while the composites are on screen: the galaxy holds still for it. */
  get focus() { return this.want ? this.open : null; }
  node(a: string | null) { return this.nodes.find((n) => n.a === a) ?? null; }

  /** The open composite's tokens become its moons; launches are tied to their community below. */
  openComposite(c: Composite | null, home: (a: string) => THREE.Vector3 | null) {
    for (const m of this.moons) { m.line?.removeFromParent(); m.line?.geometry.dispose(); m.el.remove(); }
    this.moons = []; this.open = c?.address.toLowerCase() ?? null;
    const n = this.node(this.open); if (!c || !n) return;
    const core = c.legs.filter((l) => l.role === "core"), max = Math.max(...core.map((l) => l.weightBps ?? 1), 1);
    core.forEach((l, i) => {
      const w = Math.sqrt((l.weightBps ?? max / 2) / max);
      const el = document.createElement("span"); el.className = "omoon"; el.innerHTML = "<em></em><b></b><i></i>";
      const face = el.firstElementChild as HTMLElement;
      if (l.image) { const im = new Image(); im.alt = ""; im.onerror = () => { im.remove(); face.textContent = l.symbol.slice(0, 1); }; im.src = l.image; face.appendChild(im); } else face.textContent = l.symbol.slice(0, 1);
      el.children[1].textContent = l.symbol; el.children[2].textContent = l.weightBps != null ? (l.weightBps / 100).toFixed(0) + "%" : ""; this.layer.appendChild(el);
      const to = home(l.address.toLowerCase()); let line: THREE.Line | null = null;
      if (to) {
        const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(33 * 3), 3)); g.setAttribute("u", new THREE.Float32BufferAttribute(Array.from({ length: 33 }, (_, k) => k / 32), 1));
        line = new THREE.Line(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uA: { value: 0 } }, vertexShader: FLOW_VS, fragmentShader: FLOW_FS }));
        line.frustumCulled = false; this.group.add(line);
      }
      this.moons.push({ p: new THREE.Vector3(), size: n.r * (0.24 + 0.3 * w), el, face, r: n.r * (1.5 + (i % 3) * 0.5), speed: (i % 2 ? -1 : 1) * (0.10 + 0.05 * (1 - w)), ph: (i / core.length) * Math.PI * 2, tilt: 0.28 + (i % 3) * 0.16, line, to });
    });
  }

  pulse(a: string) {
    const n = this.node(a.toLowerCase()); if (!n) return; n.hot = 1.6;
    if (this.reduced || !this.group.visible || this.pulses.length > 12) return;
    const m = new THREE.Mesh(new THREE.TorusGeometry(1, 0.01, 5, 96), new THREE.MeshBasicMaterial({ color: 0xf6dca6, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.position.copy(n.pos); m.userData.r = n.r; this.group.add(m); this.pulses.push({ m, t0: performance.now() });
  }

  step(dt: number, now: number, t: number, camera: THREE.PerspectiveCamera, w: number, h: number) {
    this.show += (this.want - this.show) * Math.min(1, dt * 3.2);
    if (this.want === 0 && this.show < 0.01) { if (this.group.visible) { this.group.visible = false; for (const n of this.nodes) n.el.style.visibility = "hidden"; for (const m of this.moons) m.el.style.visibility = "hidden"; } return; }
    this.group.updateMatrixWorld();
    const T = this.reduced ? 0 : t, s = this.show;
    for (const l of this.tracks) ((l as THREE.Line).material as THREE.LineBasicMaterial).opacity = 0.16 * s * (this.open ? 0.4 : 1);
    const inv = this.group.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(camera.quaternion);
    const place = (el: HTMLElement, p: THREE.Vector3, dy: number, op: number) => {
      const q = this.group.localToWorld(this.v.copy(p)).project(camera);
      if (q.z > 1 || Math.abs(q.x) > 1 || Math.abs(q.y) > 1 || op < 0.05) { el.style.visibility = "hidden"; return; }
      const d = camera.position.distanceTo(this.group.localToWorld(this.v.copy(p)));
      const pxr = (dy / d) * (h / 2) / Math.tan((camera.fov * Math.PI) / 360);
      const q2 = this.group.localToWorld(this.v.copy(p)).project(camera);
      el.style.visibility = "visible"; el.style.opacity = String(Math.min(1, op));
      el.style.transform = `translate(${((q2.x * 0.5 + 0.5) * w).toFixed(1)}px, ${((-q2.y * 0.5 + 0.5) * h + pxr + 4).toFixed(1)}px) translateX(-50%)`;
    };
    for (const n of this.nodes) {
      n.hot = Math.max(n.a === this.hover ? 1 : 0, n.hot - dt * 0.8);
      const on = this.open === n.a, fade = this.open && !on ? 0.22 : 1;
      n.hoops.forEach((m, i) => { m.rotation.z = T * (0.16 + i * 0.07) * (i % 2 ? -1 : 1); m.rotation.x += this.reduced ? 0 : dt * 0.05 * (i % 2 ? -1 : 1); (m.material as THREE.MeshBasicMaterial).opacity = (on ? 0.34 + n.hot * 0.4 : 0.5 + n.hot * 0.4) * s * fade; });
      n.core.quaternion.copy(inv);
      const u = (n.core.material as THREE.ShaderMaterial).uniforms; u.uA.value = s * fade * (on ? 0.5 : 0.9); u.uHot.value = n.hot;
      n.g.scale.setScalar(n.r * (0.6 + 0.4 * s) * (1 + n.hot * 0.06));
      const big = n.el.classList.contains("big"), show = big || n.a === this.hover || on;
      place(n.el, n.pos, n.r, show ? s * (this.open && !on ? 0.35 : 1) : 0);
      if (!show) n.el.style.visibility = "hidden";
      if (big) { const b = n.card.pool?.premiumBps ?? null; const tx = b == null ? "" : Math.abs(b) < 5 ? "at value" : `${(Math.abs(b) / 100).toFixed(2)}% ${b < 0 ? "under" : "over"}`; const i = n.el.lastElementChild!; if (i.textContent !== tx) i.textContent = tx; }
    }
    const n = this.node(this.open);
    if (n) for (const m of this.moons) {
      const a = m.ph + T * m.speed;
      m.p.set(n.pos.x + Math.cos(a) * m.r, n.pos.y + Math.sin(a) * Math.sin(m.tilt) * m.r * 0.6, n.pos.z + Math.sin(a) * m.r);
      const wp = this.group.localToWorld(this.v.copy(m.p)), d = camera.position.distanceTo(wp), q = wp.project(camera);
      const px = Math.max(20, Math.min(84, ((m.size / d) * h) / Math.tan((camera.fov * Math.PI) / 360)));
      if (q.z > 1 || Math.abs(q.x) > 1.05 || Math.abs(q.y) > 1.05) m.el.style.visibility = "hidden";
      else {
        m.el.style.visibility = "visible"; m.el.style.opacity = s.toFixed(2); m.el.style.zIndex = String(Math.round(4000 - d));
        m.el.style.transform = `translate(${((q.x * 0.5 + 0.5) * w).toFixed(1)}px, ${((-q.y * 0.5 + 0.5) * h - px / 2).toFixed(1)}px) translateX(-50%)`;
        m.face.style.width = m.face.style.height = px.toFixed(1) + "px";
      }
      if (m.line && m.to) {
        const p = m.line.geometry.getAttribute("position") as THREE.BufferAttribute, from = m.p;
        for (let k = 0; k <= 32; k++) { const u = k / 32, q = 1 - u; p.setXYZ(k, q * q * from.x + 2 * q * u * (from.x * 0.6 + m.to.x * 0.4) + u * u * m.to.x, q * q * from.y + 2 * q * u * (from.y + 40) * 0.8 + u * u * m.to.y, q * q * from.z + 2 * q * u * (from.z * 0.6 + m.to.z * 0.4) + u * u * m.to.z); }
        p.needsUpdate = true; const mu = (m.line.material as THREE.ShaderMaterial).uniforms; mu.uT.value = T; mu.uA.value = s;
      }
    }
    for (let k = this.pulses.length - 1; k >= 0; k--) {
      const p = this.pulses[k], u = (now - p.t0) / 1900; p.m.quaternion.copy(inv); p.m.scale.setScalar(p.m.userData.r * (1 + u * 2.6));
      (p.m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - u) * s; if (u >= 1) { p.m.removeFromParent(); p.m.geometry.dispose(); this.pulses.splice(k, 1); }
    }
  }
}
