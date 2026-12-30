import * as THREE from "three";
import type { SceneViewPreset } from "./packingSceneTypes";

// Local X is container length, Y is height, Z is width. Keep the long edge
// horizontal in plan view. A small positive Z avoids the orbit pole singularity.
export function sceneDirection(view: SceneViewPreset, size: THREE.Vector3, aspect: number) {
  if (view === "top") return new THREE.Vector3(0, 1, 1e-6).normalize();
  if (view === "front") return new THREE.Vector3(0, 0, 1);
  if (view === "side") return new THREE.Vector3(1, 0, 0);

  // Aim across a long box on wide screens and show more depth on narrow
  // screens. Match the projected box aspect, keeping three faces visible.
  const direction = new THREE.Vector3();
  let low = 0, high = 1;
  for (let i = 0; i < 12; i++) {
    const t = (low + high) / 2;
    const yaw = THREE.MathUtils.degToRad(16 + 46 * t);
    const pitch = THREE.MathUtils.degToRad(16 + 19 * t);
    const width = size.x * Math.cos(yaw) + size.z * Math.sin(yaw);
    const depth = size.x * Math.sin(yaw) + size.z * Math.cos(yaw);
    const height = size.y * Math.cos(pitch) + depth * Math.sin(pitch);
    if (width > aspect * height) low = t;
    else high = t;
    direction.setFromSphericalCoords(1, Math.PI / 2 - pitch, yaw);
  }
  return direction;
}

export function fitSceneCamera(camera: THREE.OrthographicCamera, size: THREE.Vector3, aspect: number) {
  // Absolute projections give the exact spans of all eight bounding corners.
  // OrbitControls owns zoom and pan. Reframing never overwrites either one.
  const span = (axis: THREE.Vector3) => {
    axis.applyQuaternion(camera.quaternion);
    return Math.abs(axis.x) * size.x + Math.abs(axis.y) * size.y + Math.abs(axis.z) * size.z;
  };
  const width = span(new THREE.Vector3(1, 0, 0));
  const height = span(new THREE.Vector3(0, 1, 0));
  const halfHeight = 0.55 * Math.max(width / aspect, height, 0.01);
  camera.top = halfHeight;
  camera.bottom = -halfHeight;
  camera.right = halfHeight * aspect;
  camera.left = -camera.right;
  camera.updateProjectionMatrix();
}
