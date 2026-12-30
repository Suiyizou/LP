import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import ts from "typescript";
import * as THREE from "three";

const source = readFileSync(new URL("../src/visualization/packingSceneFraming.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
});
const api = {};
new Function("exports", "require", outputText)(api, (module) => {
  assert.equal(module, "three");
  return THREE;
});

function project(view, size, aspect) {
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 2000);
  const center = new THREE.Vector3(0.1, size.y / 2, -0.2);
  camera.position.copy(center).addScaledVector(api.sceneDirection(view, size, aspect), size.length() + 5);
  camera.lookAt(center);
  camera.updateMatrixWorld();
  api.fitSceneCamera(camera, size, aspect);
  const box = new THREE.Box3();
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
    const corner = new THREE.Vector3(x, y, z).multiply(size).multiplyScalar(0.5).add(center);
    const p = corner.project(camera);
    for (const axis of ["x", "y", "z"]) assert.ok(Math.abs(p[axis]) < 1, view + " clipped " + axis);
    box.expandByPoint(p);
  }
  const {x, y} = box.max;
  assert.ok(Math.abs(x + box.min.x) < 1e-6 && Math.abs(y + box.min.y) < 1e-6);
  assert.ok(Math.max(x, y) >= 0.9 && Math.max(x, y) <= 0.92);
  return { x, y, ratio: x * aspect / y, camera };
}

for (const [name, length, width, height] of [
  ["20GP", 590, 235.2, 239.5], ["40GP", 1203.2, 235.2, 239.5],
  ["40HQ", 1203.2, 235, 270], ["45HQ", 1355.6, 235.2, 269.8],
  ["rail", 1640, 280, 310], ["tall load", 460, 330, 670]
]) {
  test(name + " fits four views across portrait, panel, fullscreen and wide layouts", () => {
    const size = new THREE.Vector3(length, height, width).multiplyScalar(12 / Math.max(length, height, width));
    for (const aspect of [0.65, 1, 1.5, 1256 / 480, 3.4]) {
      const iso = project("iso", size, aspect);
      if (name === "40GP" && aspect === 1256 / 480) assert.ok(iso.x > 0.88 && iso.y > 0.88);
      for (const [view, ratio] of [["top", length / width], ["front", length / height], ["side", width / height]]) {
        assert.ok(Math.abs(project(view, size, aspect).ratio - ratio) < 0.0001, view);
      }
    }
  });
}

test("resizing a manually adjusted view preserves the user's pan, zoom, and direction", () => {
  const size = new THREE.Vector3(12, 2.4, 2.35);
  const { camera } = project("iso", size, 2.6);
  camera.zoom = 1.45;
  camera.position.x += 0.4;
  camera.rotateY(0.07);
  const pose = camera.clone();
  api.fitSceneCamera(camera, size, 1.3);
  assert.equal(camera.zoom, 1.45);
  assert.ok(camera.position.equals(pose.position));
  assert.ok(camera.quaternion.equals(pose.quaternion));
  assert.equal(camera.right / camera.top, 1.3);
});
