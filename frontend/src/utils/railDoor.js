// Compare the physical handling unit plus horizontal/overhead handling allowance.
// A computational group enters one piece at a time, not as a single pallet.
function clears(dimension, gap, opening) {
  const limit = Number(opening);
  if (!Number.isFinite(limit) || limit <= 0) return true;
  const size = Number(dimension);
  if (!Number.isFinite(size) || size <= 0) return false;
  const required = size + gap;
  return required <= limit || required - limit <= Number.EPSILON * limit;
}

export function fitsRailDoor(box, physicalWidthCm, physicalHeightCm, gapCm = box?.gapCm ?? 0) {
  const gap = Number(gapCm);
  return Number.isFinite(gap) && gap >= 0 &&
    clears(physicalWidthCm, gap, box?.doorWidthCm) &&
    clears(physicalHeightCm, gap, box?.doorHeightCm);
}
