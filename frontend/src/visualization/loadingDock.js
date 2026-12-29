import * as THREE from 'three';

// Static parts are batched by visibility, rather than making a draw call for
// every corrugation, hinge or tick mark. Coordinates are in centimetres.
function steelBatch() {
  const pos = [],
    indices = [],
    colors = [];
  const palette = new Map();
  function face(a, b, c, d, hex, shadow = 1) {
    if (!palette.has(hex)) palette.set(hex, new THREE.Color(hex));
    const { r, g, b: blue } = palette.get(hex);
    const n = pos.length / 3;
    pos.push(...a, ...b, ...c, ...d);
    for (const shade of [shadow, shadow, 1, 1]) colors.push(r * shade, g * shade, blue * shade);
    indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  function box(x, y, z, w, h, l, hex) {
    if (w <= 0 || h <= 0 || l <= 0) return;
    const x0 = x - w / 2,
      x1 = x + w / 2,
      y0 = y - h / 2,
      y1 = y + h / 2,
      z0 = z - l / 2,
      z1 = z + l / 2;
    const a = [x0, y0, z0],
      b = [x1, y0, z0],
      c = [x1, y0, z1],
      d = [x0, y0, z1];
    const e = [x0, y1, z0],
      f = [x1, y1, z0],
      i = [x1, y1, z1],
      j = [x0, y1, z1];
    face(a, b, c, d, hex);
    face(j, i, f, e, hex);
    face(d, c, i, j, hex);
    face(b, a, e, f, hex);
    face(a, d, j, e, hex);
    face(c, b, f, i, hex);
  }
  function rod(x, y, z, r, h, hex) {
    let a = [x + r, y - h / 2, z],
      d = [x + r, y + h / 2, z];
    for (let i = 1; i <= 10; i++) {
      const angle = (i * Math.PI) / 5;
      const bx = x + Math.cos(angle) * r,
        bz = z + Math.sin(angle) * r;
      const b = [bx, y - h / 2, bz],
        c = [bx, y + h / 2, bz];
      face(a, b, c, d, hex);
      face(d, c, [x, y + h / 2, z], [x, y + h / 2, z], hex);
      a = b;
      d = c;
    }
  }
  function mount(parent, name, material) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  return { box, face, rod, mount };
}

// Repeating, deterministic textures without network, canvas or image dependencies.
function surface(wood) {
  const size = 256,
    pixels = new Uint8Array(size * size * 4);
  let seed = 72191;
  const noise = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296 - 0.5;
  for (let v = 0; v < size; v++) {
    const row = noise();
    for (let u = 0; u < size; u++) {
      const i = (v * size + u) * 4,
        x = (u * Math.PI) / 128,
        z = (v * Math.PI) / 128;
      const grain = wood
        ? 222 +
          12 * noise() +
          15 * row +
          7 * Math.sin(67 * z + 2 * Math.cos(x) + Math.sin(3 * x + 7 * z)) +
          5 * Math.sin(17 * z + Math.cos(2 * x))
        : 244 + 12 * noise() + 3 * Math.sin(5 * x + Math.sin(9 * z)) + 2 * Math.cos(4 * z + Math.sin(3 * x));
      const joint = !wood && (u === 0 || v === 0);
      const shade = joint ? 201 : Math.min(255, grain);
      pixels.set([shade, shade, shade, 255], i);
    }
  }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

// Soft contact shading remains visible even on machines where the parent
// renderer disables real-time shadow maps.
function contactShadows(group, L, W) {
  const pos = [],
    colors = [],
    indices = [];
  function patch(x0, x1, z0, z1, y, strength, edge) {
    const n = pos.length / 3;
    for (const [j, z] of [z0 - edge, z0, z1, z1 + edge].entries()) {
      for (const [i, x] of [x0 - edge, x0, x1, x1 + edge].entries()) {
        pos.push(x, y, z);
        colors.push(1, 1, 1, i > 0 && i < 3 && j > 0 && j < 3 ? strength : 0);
        if (i < 3 && j < 3) {
          const k = n + j * 4 + i;
          indices.push(k, k + 4, k + 1, k + 1, k + 4, k + 5);
        }
      }
    }
  }
  patch(-6, L + 6, -8, W + 8, -23.74, 0.27, 22);
  patch(-12, L, -14, W + 6, -23.65, 0.105, 40);
  patch(L + 4, L + 86, -7, W + 7, -23.52, 0.18, 20);
  patch(L + 90, L + 92, W / 2 - 7200, W / 2 + 7200, -23.76, 0.2, 20);
  patch(-2, L + 1, -1, 0, 0.09, 0.2, 9);
  patch(-2, L + 1, W, W + 1, 0.09, 0.2, 9);
  patch(-1, 0, -1, W + 1, 0.1, 0.18, 11);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  geometry.setIndex(indices);
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({
      color: 0x182e44,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
    })
  );
  mesh.name = 'Floor contact shadows';
  mesh.renderOrder = -10;
  group.add(mesh);
}

function deck(group, L, W, rail) {
  contactShadows(group, L, W);
  const ground = surface(false);
  ground.repeat.set(48, 48);
  const concrete = new THREE.MeshStandardMaterial({ color: 0xd8e1ea, roughness: 0.96, map: ground });
  const lower = new THREE.Mesh(new THREE.PlaneGeometry(14400, 14400), concrete);
  lower.rotation.x = -Math.PI / 2;
  lower.position.set(L / 2, -24, W / 2);
  lower.receiveShadow = true;
  lower.name = 'Apron';
  group.add(lower);
  const upper = new THREE.Mesh(new THREE.PlaneGeometry(14400, 14400), concrete);
  upper.rotation.x = -Math.PI / 2;
  upper.position.set(L + 7200 + 90, 0, W / 2);
  upper.receiveShadow = true;
  upper.name = 'Dock';
  group.add(upper);

  const map = surface(true);
  map.repeat.set(L / 185, W / 96);
  const timber = new THREE.Mesh(
    new THREE.PlaneGeometry(L, W),
    new THREE.MeshStandardMaterial({
      map,
      color: 0xc79c6b,
      roughness: 0.92,
    })
  );
  timber.name = 'Timber floor';
  timber.rotation.x = -Math.PI / 2;
  timber.position.set(L / 2, 0, W / 2);
  timber.receiveShadow = true;
  group.add(timber);
  const pad = steelBatch(),
    { box, face } = pad;
  const rows = Math.max(3, Math.min(20, Math.round(W / 29)));
  const cols = Math.max(2, Math.min(20, Math.round(L / 200)));
  for (let i = 1; i < rows; i++) box(L / 2, 0.03, (W * i) / rows, L, 0.04, 0.28, 0x775838);
  for (let i = 1; i < cols; i++) box((L * i) / cols, 0.03, W / 2, 0.35, 0.04, W, 0x775838);
  // Frosted edge and embedded stainless bridge plate. Its top is level
  // with the container floor, so there is no ramp or step in the rendering.
  box(L + 90, -12, W / 2, 1, 24, 14400, 0x748497);
  box(L + 45, -2.4, W / 2, 90, 4, W + 24, 0x6d8190);
  box(L + 46, -0.33, W / 2, 87, 0.66, W, 0x8fa1ae);
  for (let x = 9; x < 90; x += 5) box(L + x, 0.035, W / 2, 0.75, 0.07, W - 1, 0x687d8c);
  for (const side of [-1, 1]) {
    const edge = side === 1 ? W : 0;
    const z = edge + side * 7;
    box(L + 45, 0.045, z, 90, 0.08, 10, 0x293849);
    for (let n = 0; n < 5; n++) {
      const x = L + 6 + n * 16,
        y = 0.14;
      face([x, y, z - 5], [x + 8, y, z - 5], [x + 15, y, z + 5], [x + 7, y, z + 5], 0xffbe30);
    }
    // Distinct receiving edge, paint and expansion joints on the approach.
    box(L + 98, 0.05, z + side * 107, 15, 0.09, 182, 0x2b3b4c);
    for (let k = 0; k < 9; k++) {
      const t = z + side * (18 + k * 20),
        y = 0.15;
      face(
        [L + 91, y, t],
        [L + 105, y, t + side * 10],
        [L + 105, y, t + side * 20],
        [L + 91, y, t + side * 10],
        0xffb622
      );
    }
    // Small pads and cross-bearers distinguish the two chassis styles.
    for (const x of [5, L - 5]) box(x, -19, z, 19, 10, 12, rail ? 0x4b535c : 0x40536b);
    if (rail) box(L / 2, -18, z, L, 7, 12, 0x535f72);
  }
  return pad;
}

export function createLoadingDock(plan, rail = false) {
  const L = plan.lengthCm,
    W = plan.widthCm,
    H = plan.heightCm;
  const DW = Math.min(W, plan.doorWidthCm || W);
  const DH = Math.min(H, plan.doorHeightCm || H);
  const margin = (W - DW) / 2;
  const lane = Math.min(2800, Math.max(750, Number(plan.settings?.approachCm) || 750));
  const group = new THREE.Group();
  group.name = rail ? 'Rail dock' : 'Marine dock';
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.19,
    roughness: 0.62,
    side: THREE.DoubleSide,
  });
  const blue = rail ? 0x245875 : 0x1e5086;
  const rib = rail ? 0x326582 : 0x2b6098;
  const lip = rail ? 0x477b91 : 0x437caf;
  const deep = 0x123356,
    iron = 0x354b5f,
    metal = 0xb8c5cf,
    yellow = 0xf9b52b,
    dark = 0x152631;
  const base = deck(group, L, W, rail);
  const { box } = base;
  box(L / 2, -7.1, W / 2, L + 10, 14, W + 12, deep);
  for (const side of [-1, 1]) {
    const z = side > 0 ? W : 0,
      out = z + side * 6.3;
    box(L / 2, -7, z + side * 4, L, 14, 5, blue);
    box(L / 2, -1.2, out, L, 2.3, 1, lip);
    box(L / 2, -13, out, L, 2, 1, deep);
    for (let x = 10; x < L - 6; x += 10) {
      const height = x % 100 === 0 ? 8 : x % 50 === 0 ? 5 : 2.4;
      box(
        x,
        -2 - height / 2,
        out + side * 0.5,
        height > 5 ? 1.7 : 1,
        height,
        0.3,
        height > 5 ? yellow : 0xe5eef8
      );
    }
    for (let x = 40; x < L - 10; x += 100) {
      box(x, -9.4, out + side * 0.6, 13, 3, 0.35, rail ? 0xffb340 : 0xdce4e9);
      box(x + 7, -9.4, out + side * 0.6, 4, 3, 0.35, 0xd34532);
    }
    for (const x of [2, L - 2]) {
      box(x, -7.1, z + side * 4, 16, 14, 10, iron);
      box(x, -7.1, z + side * 9.2, 8, 5, 0.5, dark);
    }
    box(L + 106 + lane / 2, 0.08, out, lane, 0.12, 4, 0xeaaa39);
    box(L + 106 + lane / 2, 0.08, out + side * 6, lane, 0.12, 1.8, 0xffffff);
    for (let x = 145; x < lane + 106; x += 100) box(L + x, 0.08, out + side * 17, 3, 0.12, 15, 0xf5f8f9);
  }
  base.mount(group, 'Sills and bridge', material);

  function wall(side) {
    const b = steelBatch(),
      length = side ? L : W;
    const z = side > 0 ? W : 0;
    const point = (t, y, d) => (side ? [t, y, z + side * d] : [-d, y, t]);
    const cells = Math.max(1, Math.min(125, Math.round(length / 28)));
    const pitch = length / cells;
    const profile = [
      [0, 0.15],
      [0.34, 0.15],
      [0.5, 3.7],
      [0.84, 3.7],
      [1, 0.15],
    ];
    for (let j = 0; j < cells; j++) {
      for (let k = 0; k < 4; k++) {
        const [a, ad] = profile[k],
          [c, cd] = profile[k + 1];
        const u = (j + a) * pitch,
          v = (j + c) * pitch;
        b.face(
          point(u, 0, ad),
          point(v, 0, cd),
          point(v, H, cd),
          point(u, H, ad),
          k === 0 ? rib : k === 2 ? blue : lip,
          0.63
        );
      }
    }
    if (side) {
      b.box(L / 2, H + 3, z + side * 2, L, 6, 7, blue);
      b.box(L / 2, H + 6.2, z + side * 2, L, 1, 7.1, lip);
      b.box(L / 2, 2, z + side * 2, L, 4, 4, deep);
      b.box(-3, H / 2, z + side * 2, 7, H, 6, blue);
      b.box(-2, H + 4.5, z + side * 2, 13, 9, 10, iron);
    } else {
      b.box(-3, H + 2.5, W / 2, 6, 6, W + 5, blue);
      b.box(-3, 1.5, W / 2, 6, 3, W, deep);
    }
    return b.mount(group, side ? 'Fluted side' : 'Headboard', material);
  }
  const sides = [wall(-1), wall(1)];
  const head = wall(0);

  const lintel = steelBatch();
  lintel.box(L + 3.5, (DH + H + 6) / 2, W / 2, 7, H - DH + 6, W + 9, blue);
  lintel.box(L + 7.3, DH + 2, W / 2, 0.5, 4, DW, yellow);
  lintel.box(L + 3.5, H + 6.3, W / 2, 7, 0.6, W + 9, lip);
  for (const z of [0, W]) {
    lintel.box(L + 3, H + 4.5, z, 13, 9, 12, iron);
    lintel.box(L + 9.65, H + 4.5, z, 0.4, 4, 6, dark);
    lintel.box(L + 3, H + 9.3, z, 7, 0.5, 4, dark);
  }
  const top = lintel.mount(group, 'Door header', material);
  const jambs = steelBatch();
  const leaves = [-1, 1].map((side) => {
    const z = side > 0 ? W : 0;
    const inside = z - side * margin;
    jambs.box(L + 3.5, H / 2, inside + (side * (margin + 7)) / 2, 7, H, margin + 7, blue);
    jambs.box(L + 7.3, DH / 2, inside + side * 1.7, 0.65, DH, 3.4, yellow);
    jambs.box(L + 4, DH / 2, inside + side * 0.38, 7.3, DH, 0.72, metal);
    for (const y of [20, H - 21]) {
      jambs.box(L + 7.5, y, z + side * 5, 1, 18, 3.5, 0xf6f7f9);
      jambs.box(L + 8.1, y, z + side * 5, 0.4, 9, 3.5, 0xc95228);
    }
    for (const t of [0.09, 0.34, 0.66, 0.91]) {
      jambs.box(L + 4, H * t, z + side * 7, 8, 6, 6, iron);
      jambs.rod(L + 4, H * t, z + side * 11, 2.1, 11, metal);
      jambs.rod(L + 4, H * t, z + side * 11, 2.5, 2.1, iron);
    }
    // Park each leaf alongside the box, out of the clear opening.
    const leaf = steelBatch(),
      w = DW / 2;
    leaf.box(-w / 2, DH / 2, 0, w, DH, 3, blue);
    for (const y of [4, DH - 4]) leaf.box(-w / 2, y, 0, w, 8, 4, deep);
    for (const x of [-w + 2, -3]) leaf.box(x, DH / 2, 0, 5, DH, 4.6, deep);
    for (const t of [0.24, 0.46, 0.68, 0.86]) leaf.box(-w / 2, t * DH, 0, w - 8, 6, 5, lip);
    for (const x of [-w * 0.26, -w * 0.74]) {
      leaf.rod(x, DH / 2, -side * 4.1, 1.6, DH - 4, metal);
      for (const t of [0.09, 0.4, 0.68, 0.91]) leaf.box(x, DH * t, -side * 4, 6, 4, 4.7, iron);
      leaf.box(x + 7, DH * 0.36, -side * 5.5, 18, 3, 3, metal);
    }
    const panel = leaf.mount(group, 'Secured door leaf', material);
    panel.position.set(L + 4, 0, z + side * 11);
    panel.rotation.y = side * 0.16;
    return panel;
  });
  const portal = jambs.mount(group, 'Door jambs', material);

  function setView(nearSide = 'max', hideHead = false, overhead = false) {
    for (let i = 0; i < 2; i++) {
      const hidden = nearSide === 'both' || nearSide === (i === 0 ? 'min' : 'max');
      sides[i].visible = !hidden && !overhead;
      leaves[i].visible = !hidden || overhead;
    }
    head.visible = !hideHead && !overhead;
    top.visible = !overhead;
    portal.visible = true;
  }
  setView();
  return { group, setView };
}
