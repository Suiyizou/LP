import { cargoConstraintFlags } from "./cargoConstraints.js";

export function assignCargoModels(cargos) {
  // Classify each row once, including any handling instructions in its notes.
  const groups = new Map();
  const rows = cargos.map((cargo) => {
    const name = cleanCell(cargo.name);
    if (!name) return null;
    if (!groups.has(name)) groups.set(name, new Map());
    const group = groups.get(name);
    const key = dimensionKey(cargo);
    group.set(key, 0);
    return { group, key };
  });
  for (const group of groups.values()) {
    [...group.keys()].sort(compareDimensionKey).forEach((key, index) => group.set(key, index));
  }

  return cargos.map((cargo, index) => {
    const row = rows[index];
    if (!row || row.group.size <= 1 || cleanCell(cargo.model)) return { ...cargo };
    const modelIndex = row.group.get(row.key);
    return { ...cargo, model: `型号 ${modelLabel(modelIndex)}` };
  });
}

function cleanCell(value) {
  if (value == null) return "";
  return String(value).replace(/\uFEFF/g, "").trim();
}

function dimensionKey(cargo) {
  const flags = cargoConstraintFlags(cargo);
  return [
    round2(cargo.lengthCm),
    round2(cargo.widthCm),
    round2(cargo.heightCm),
    round2(cargo.weightKg),
    cargo.type || "normal",
    flags.nonStack,
    flags.keepUpright,
    Boolean(flags.noRotate)
  ].join("|");
}

function compareDimensionKey(a, b) {
  const aParts = a.split("|");
  const bParts = b.split("|");
  for (let index = 0; index < 4; index += 1) {
    const difference = Number(aParts[index] || 0) - Number(bParts[index] || 0);
    if (difference) return difference;
  }
  return String(aParts[4] || "").localeCompare(String(bParts[4] || ""));
}

function modelLabel(index) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  if (index < alphabet.length) return alphabet[index];
  return `${alphabet[index % alphabet.length]}${Math.floor(index / alphabet.length) + 1}`;
}

function round2(value) {
  return Math.round(Number(value || 0) * 100) / 100;
}
