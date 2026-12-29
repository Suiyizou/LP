import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// The fork heel is x=0. Assembly coordinates use centimetres, with Y up.
// Body detailing uses a 230 x 95 x 198 cm reference chassis. The forks and
// carriage are separate so neither the reach nor the lift scales with it.
const amber = 0xf88b18,
  yellow = 0xffaf32,
  burnt = 0xc95608;
const iron = 0x253342,
  carbon = 0x141d27,
  dark = 0x0c131a,
  rubber = 0x1a2027;
const graphite = 0x354554,
  steel = 0x687d8c,
  chrome = 0xc4d4dc,
  white = 0xf2f6f7;
const sides = [-1, 1];
const halfPi = Math.PI / 2;
const positive = (v, fallback) => (Number.isFinite(+v) && +v > 0 ? +v : fallback);

// Batch the many small, differently coloured parts per moving assembly. No
// geometry allocation or instancing updates during playback.
function assembly(name, material, draw) {
  const parts = [];
  const add = (geometry, color, x, y, z, rz = 0, rx = 0, ry = 0) => {
    const geo = geometry.index ? geometry.toNonIndexed() : geometry;
    if (geo !== geometry) geometry.dispose();
    geo.deleteAttribute('uv');
    if (rx) geo.rotateX(rx);
    if (ry) geo.rotateY(ry);
    if (rz) geo.rotateZ(rz);
    geo.translate(x, y, z);
    const rgb = new THREE.Color(color);
    const colors = new Float32Array(geo.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i);
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    parts.push(geo);
  };
  const box = (x, y, z, l, h, w, color, radius = 0, rz = 0, rx = 0, ry = 0) => {
    const shape = radius
      ? new RoundedBoxGeometry(l, h, w, radius >= 5 ? 2 : 1, radius)
      : new THREE.BoxGeometry(l, h, w);
    add(shape, color, x, y, z, rz, rx, ry);
  };
  const cyl = (x, y, z, r, length, color, rx = 0, rz = 0, segments = 12) =>
    add(new THREE.CylinderGeometry(r, r, length, segments), color, x, y, z, rz, rx);
  const beam = (x1, y1, x2, y2, z, depth, width, color) =>
    box(
      (x1 + x2) / 2,
      (y1 + y2) / 2,
      z,
      Math.hypot(x2 - x1, y2 - y1),
      depth,
      width,
      color,
      0,
      Math.atan2(y2 - y1, x2 - x1)
    );
  const profile = (points, z, width, color) => {
    const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    add(new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false }), color, 0, 0, z - width / 2);
  };
  draw({ add, box, cyl, beam, profile });
  const merged = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  const mesh = new THREE.Mesh(merged, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = name;
  return mesh;
}

function chassis({ box, beam, cyl, profile, add }) {
  // Recessed centre and two side aprons, leaving real wheel wells.
  box(120, 32, 0, 206, 39, 57, iron, 5);
  box(122, 26, 0, 70, 25, 88, carbon, 3);
  box(103, 42, 0, 44, 7, 88, graphite, 2);
  box(105, 46, 0, 37, 2, 80, dark);
  for (let i = 0; i < 7; i++) box(91 + i * 4.5, 47, 0, 1.8, 0.7, 73, graphite);
  box(56, 63, 0, 53, 8, 88, iron, 3);
  box(53, 67, 0, 48, 4, 81, amber, 1.5);
  box(132, 58, 0, 48, 35, 82, amber, 4);
  box(148, 75, 0, 71, 13, 82, iron, 4);
  box(153, 82, 0, 66, 6, 80, graphite, 2);
  // Rounded wrap-around cast counterweight, dark centre belt and tow pin.
  box(189, 68, 0, 79, 40, 91, amber, 9);
  box(193, 53, 0, 70, 12, 90, burnt, 5);
  box(206, 44, 0, 43, 11, 86, carbon, 4);
  box(216, 33, 0, 21, 25, 77, graphite, 4);
  box(226, 32, 0, 6, 16, 29, carbon, 2);
  box(229.3, 33, 0, 1, 9, 14, dark);
  cyl(229, 33, 0, 1, 11, chrome);
  box(228.6, 68, 0, 1.6, 16, 44, carbon, 0.6);
  for (let i = 0; i < 5; i++) box(229.4, 62 + i * 3, 0, 1, 1.1, 41, steel);
  box(190, 88, 0, 47, 2, 70, iron, 0.8);
  for (let i = 0; i < 8; i++) box(175 + i * 4.1, 89, 0, 1.6, 0.9, 62, dark);
  for (const side of sides) {
    const z = 43 * side;
    profile(
      [
        [28, 60],
        [28, 49],
        [38, 57],
        [64, 59],
        [77, 53],
        [85, 36],
        [85, 20],
        [154, 20],
        [159, 41],
        [168, 48],
        [176, 52],
        [176, 69],
        [112, 69],
        [108, 43],
        [90, 42],
        [81, 60],
      ],
      z,
      5,
      amber
    );
    box(122, 20, z, 69, 9, 6, iron, 1);
    box(107, 22, side * 45, 36, 4, 4.5, steel, 0.8);
    for (let i = 0; i < 6; i++) box(92 + i * 6, 24.1, side * 45, 2.5, 0.4, 4, carbon);
    beam(30, 54, 42, 60, z, 4.5, 7, carbon);
    beam(41, 60, 68, 60, z, 4.5, 7, carbon);
    beam(68, 60, 82, 47, z, 4.5, 7, carbon);
    beam(82, 47, 86, 33, z, 4.5, 7, carbon);
    // Dark side badge with inset LP mark, mirrored for the far side.
    box(172, 66, 45.6 * side, 68, 22, 0.8, iron, 0.3);
    const badge = (dx, dy, l, h, color = white) =>
      box(158 + side * dx, 66 + dy, side * 46.1, l, h, 0.3, color);
    badge(-12, 0, 2.6, 12);
    badge(-8, -4.7, 9, 2.6);
    badge(0, 0, 2.6, 12);
    badge(4, 4.8, 8, 2.4);
    badge(4, -0.8, 8, 2.4);
    badge(7.5, 2, 2.4, 6);
    badge(14, 4, 7, 2, yellow);
    badge(14, 4, 2, 7, yellow);
    for (let i = 0; i < 4; i++) box(184 + 4.7 * i, 66, 46.15 * side, 2, 13, 0.4, steel, 0, -0.29);
    box(228, 74, side * 30, 3.2, 10, 12, carbon, 1.3);
    box(229.7, 75.6, side * 30, 0.6, 4.6, 9, 0xff3625);
    box(229.7, 71.7, side * 30, 0.6, 2, 9, chrome);
    box(96, 51, side * 16, 12, 2.7, 10, steel, 0, -0.45);
  }
  // Suspension seat, cushion and raked backrest.
  box(135, 87, 0, 36, 6, 38, carbon, 2);
  box(133, 94, 0, 45, 10, 47, dark, 4, -0.05);
  box(132, 98, 0, 38, 6, 36, graphite, 2, -0.05);
  box(155, 115, 0, 10, 49, 46, carbon, 4, -0.2);
  box(150, 116, 0, 7, 39, 35, graphite, 3, -0.2);
  for (const s of sides) {
    box(139, 106, 24 * s, 7, 20, 4, iron, 1);
    box(133, 115, 24 * s, 28, 5, 7, carbon, 2);
  }
  // Steering column / tilted wheel, instrument binnacle and hydraulic controls.
  box(74, 74, 0, 18, 21, 63, iron, 4, 0.06);
  box(82, 84, 0, 9, 12, 23, carbon, 2, -0.18);
  box(86.7, 85, 0, 1, 7, 17, 0x4e94aa, 0, -0.18);
  beam(74, 68, 94, 108, 0, 6, 7, carbon);
  add(new THREE.TorusGeometry(13, 1.7, 6, 22), carbon, 94, 108, 0, -0.47, halfPi);
  beam(83, 113.5, 105, 102.5, 0, 2, 2, graphite);
  box(94, 108, 0, 2.5, 2.5, 24, graphite);
  cyl(94, 108, 0, 4.5, 4, iron, 0, -0.47);
  for (let i = 0; i < 3; i++) {
    beam(86, 76, 99 + i * 2, 97, 26 + i * 5, 1.8, 1.8, chrome);
    box(99 + i * 2, 97, 26 + i * 5, 4.5, 8, 4.5, i === 2 ? amber : carbon, 1.5, -0.2);
  }
  // Pillars and open safety roof.
  for (const side of sides) {
    const z = side * 39;
    beam(65, 66, 81, 180, z, 6, 6, iron);
    beam(168, 85, 160, 180, z, 7, 6, iron);
    beam(79, 179, 93, 187, z, 7, 6, iron);
    beam(93, 187, 153, 187, z, 7, 6, iron);
    beam(153, 187, 161, 179, z, 7, 6, iron);
    beam(70, 99, 75, 134, z - 2 * side, 2.5, 2.5, chrome);
    box(72, 171, z, 10, 8, 13, carbon, 1.6);
    box(66.9, 171, z, 0.9, 6, 10, white);
    box(163, 169, z, 8, 8, 10, carbon, 1);
    box(167, 169, z, 1, 5, 7, 0xff3724);
    box(73, 148, z + side * 4, 4, 15, 8, carbon, 1.6, 0, 0, -side * 0.27);
    box(75, 148, z + side * 4, 0.6, 12, 6, chrome, 0, 0, 0, -side * 0.27);
    box(122, 187, side * 42.3, 41, 2, 0.7, yellow);
  }
  box(85, 183, 0, 10, 6, 79, iron, 1);
  box(156, 183, 0, 10, 6, 79, iron, 1);
  for (let i = 0; i < 7; i++) box(97 + i * 8.6, 186, 0, 4.3, 5, 78, graphite, 0.6);
  cyl(151, 190, 29, 5, 5, iron);
}

function axle(material, radius, wheelWidth, track) {
  return assembly('Wheel pair', material, ({ add, box, cyl }) => {
    for (const s of sides) {
      const centre = (s * track) / 2;
      const edge = centre + (s * wheelWidth) / 2;
      const r = radius;
      // Rounded radial profile and alternating solid rubber tread blocks.
      const half = wheelWidth / 2;
      const contour = [
        [0, -half],
        [r * 0.88, -half],
        [r - 1.35, 1 - half],
        [r - 1, -half + 2],
        [r - 1, half - 2],
        [r - 1.35, half - 1],
        [r * 0.88, half],
        [0, half],
      ].map(([x, y]) => new THREE.Vector2(x, y));
      add(new THREE.LatheGeometry(contour, 28), rubber, 0, 0, centre, 0, halfPi);
      for (let i = 0; i < 24; i++) {
        const angle = (i * Math.PI) / 12;
        box(
          (r - 0.75) * Math.cos(angle),
          (r - 0.75) * Math.sin(angle),
          centre,
          1.1,
          0.165 * r,
          wheelWidth - 2.5,
          carbon,
          0,
          angle,
          i % 2 ? 0.08 : -0.08
        );
      }
      cyl(0, 0, edge, 0.61 * r, 0.9, dark, halfPi, 0, 24);
      cyl(0, 0, edge + s * 0.7, 0.52 * r, 0.9, steel, halfPi, 0, 24);
      cyl(0, 0, edge + s * 1.3, 0.39 * r, 1, chrome, halfPi, 0, 20);
      cyl(0, 0, edge + s * 2, 0.23 * r, 1.2, graphite, halfPi);
      for (let i = 0; i < 6; i++) {
        const angle = (i * Math.PI) / 3;
        cyl(
          r * 0.31 * Math.cos(angle),
          r * 0.31 * Math.sin(angle),
          edge + s * 1.9,
          1.35,
          1.1,
          carbon,
          halfPi,
          0,
          6
        );
      }
    }
  });
}

// The upright and crosshead are driven independently of cargo side shift.
function outerMast({ box, cyl, beam }) {
  box(22, 24, 0, 14, 16, 73, iron, 2);
  box(22, 192, 0, 15, 10, 75, iron, 2);
  for (const s of sides) {
    box(21.5, 104, s * 34, 17, 188, 7, iron, 1);
    box(21.5, 100, s * 37.5, 11, 171, 1, carbon);
    box(15, 103, s * 37.8, 1.4, 181, 0.6, steel);
    box(28, 103, s * 37.8, 1.4, 181, 0.6, steel);
    box(21, 122, 38.2 * s, 7, 21, 0.6, yellow);
    for (let i = 0; i < 3; i++) box(21, 115 + i * 6, s * 38.6, 7, 3, 0.55, carbon, 0, -0.44);
    cyl(26, 75, s * 15, 4.8, 109, graphite);
    cyl(26, 128, s * 15, 5.1, 6, chrome);
    cyl(26, 157, s * 15, 2.9, 54, chrome);
    beam(26, 90, 54, 62, s * 32, 7, 7, graphite);
    beam(26, 90, 39, 77, s * 32, 4, 7.3, chrome);
    box(23, 145, s * 6, 2.5, 85, 2.5, dark);
  }
}

function slidingMast({ box, cyl }) {
  for (const s of sides) {
    box(15.6, 104, s * 24.5, 12, 176, 8, steel, 0.8);
    box(15.5, 104, s * 24.5, 13, 176, 4, iron);
    box(16, 103, s * 19, 3, 174, 2, dark);
    cyl(16, 189, s * 19, 5, 4, graphite, halfPi);
    cyl(16, 189, s * 19, 2, 5, chrome, halfPi);
  }
  box(15.5, 195, 0, 12, 6, 57, iron, 1);
}

function createCarriage(settings, material, width, height, reach) {
  const span = width * 0.74;
  const top = Math.min(76, height * 0.385);
  const forkWidth = positive(settings.forkWidthCm, Math.min(10, width * 0.105));
  const spacing = positive(settings.forkSpacingCm, 2 * Math.min(22, width * 0.23));
  return assembly('Forks and load backrest', material, ({ box, profile }) => {
    box(5, 13, 0, 8, 10, span, iron);
    box(5, top * 0.55, 0, 8, 7, span, iron);
    box(4, top - 2, 0, 5, 4, span, amber);
    for (let i = -3; i <= 3; i++) box(5, top * 0.7, (i * span) / 9, 3, top * 0.53, 2.3, graphite);
    for (const s of sides) {
      box(4, top * 0.5 + 4, s * (span / 2 - 2), 6, top - 8, 4, amber);
      const z = (s * spacing) / 2;
      box(2, top * 0.3 + 1, z, 4, top * 0.6 - 2, forkWidth, steel);
      // The tine has a bevelled toe and sits in the pallet pocket, not below it.
      profile(
        [
          [0, 2],
          [-reach, 2],
          [-reach, 3.2],
          [-reach * 0.89, 6],
          [0, 6],
        ],
        z,
        forkWidth,
        steel
      );
      box(-reach * 0.72, 6, z, reach * 0.24, 0.01, forkWidth * 0.95, chrome);
    }
  });
}

export function createForklift(settings = {}) {
  const length = positive(settings.truckLengthCm, 230);
  const width = positive(settings.truckWidthCm, 95);
  const height = positive(settings.truckHeightCm, 198);
  const reach = positive(settings.forkLengthCm, 120);
  const group = new THREE.Group();
  group.name = 'Counterbalance forklift';
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.64, metalness: 0.11 });
  const fixed = assembly('Chassis, overhead guard and cockpit', metal, chassis);
  const mast = assembly('Outer mast', metal, outerMast);
  const slide = assembly('Inner mast', metal, slidingMast);
  const fork = createCarriage(settings, metal, width, height, reach);
  const sx = length / 230,
    sy = height / 198,
    sz = width / 95;
  fixed.scale.set(sx, sy, sz);
  mast.scale.set(1, sy, sz);
  slide.scale.copy(mast.scale);
  const front = axle(metal, 28, 15, 74);
  const rear = axle(metal, 23, 13, 75);
  // A wheel rotates before its parent's scale to keep the contact patches
  // stable at all travel distances, even on non-reference equipment.
  const runningGear = new THREE.Group();
  runningGear.scale.copy(fixed.scale);
  front.position.set(55, 28, 0);
  rear.position.set(185, 23, 0);
  runningGear.add(front, rear);
  const beacon = new THREE.Mesh(
    new THREE.CylinderGeometry(3.1, 4, 6, 14),
    new THREE.MeshBasicMaterial({ color: yellow })
  );
  beacon.position.set(151 * sx, 195 * sy, 29 * sz);
  beacon.scale.copy(fixed.scale);
  const contact = new THREE.Mesh(
    new THREE.CircleGeometry(1, 32),
    new THREE.MeshBasicMaterial({ color: 0x152332, transparent: true, opacity: 0.19, depthWrite: false })
  );
  contact.rotation.x = -halfPi;
  contact.scale.set(length * 0.44, width * 0.48, 1);
  contact.position.set(length * 0.54, 0.12, 0);
  group.add(fixed, mast, slide, fork, runningGear, beacon, contact);
  function update(forkHeightCm = 0, shiftCm = 0, travelCm = 0, stopped = false) {
    fork.position.set(0, forkHeightCm, shiftCm);
    slide.position.y = Math.max(0, forkHeightCm + Math.min(76, height * 0.385) + 4 - height);
    front.rotation.z = -travelCm / (28 * sx);
    rear.rotation.z = -travelCm / (23 * sx);
    beacon.material.color.setHex(stopped ? 0xff1e1a : 0xffb923);
  }
  update();
  return { group, update };
}
