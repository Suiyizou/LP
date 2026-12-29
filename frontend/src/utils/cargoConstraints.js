import { handlingNotes } from "../i18n/cargoHandlingTerms.js";

export function cargoConstraintFlags(cargo = {}) {
  const type = String(cargo?.type || "").trim().toLowerCase();
  const notes = handlingNotes(cargoConstraintSearchText(cargo));
  const explicitNonStack = firstConstraintBoolean(
    cargo?.nonStack,
    cargo?.nonStackable,
    cargo?.constraints?.nonStack,
    cargo?.constraints?.nonStackable
  );
  const explicitKeepUpright = firstConstraintBoolean(
    cargo?.keepUpright,
    cargo?.upright,
    cargo?.constraints?.keepUpright
  );
  const noRotate = constraintBoolean(cargo?.rotatable) === false ||
    (firstConstraintBoolean(cargo?.noRotate, cargo?.constraints?.noRotate) ?? notes.noRotate);
  return {
    nonStack: explicitNonStack ?? (type === "nonstack" || notes.nonStack),
    keepUpright: noRotate || (explicitKeepUpright ?? (type === "upright" || notes.keepUpright)),
    noRotate
  };
}

export function normalizeCargoConstraints(cargo = {}) {
  const flags = cargoConstraintFlags(cargo);
  return {
    ...cargo,
    ...flags
  };
}

export function cargoConstraintKeys(cargo = {}) {
  const flags = cargoConstraintFlags(cargo);
  return [
    flags.nonStack ? "nonStack" : "",
    flags.keepUpright ? "keepUpright" : "",
    flags.noRotate ? "noRotate" : ""
  ].filter(Boolean);
}

export function cargoHandlingUnitType(cargo = {}) {
  const handlingUnit = String(
    cargo?.packageInfo?.handlingUnitType
    || cargo?.packageInfo?.packageUnit
    || ""
  ).trim().toLowerCase();
  const handlingUnitAliases = ["pallet", "skid", "crate", "wooden", "wooden-crate", "wooden-case", "wooden crate", "\u6728\u7bb1"];
  if (handlingUnitAliases.includes(handlingUnit)) return "pallet";
  const type = String(cargo?.type || "").trim().toLowerCase();
  return handlingUnitAliases.includes(type) ? "pallet" : "normal";
}

function cargoConstraintSearchText(cargo) {
  return [
    cargo?.type,
    cargo?.remark,
    cargo?.handlingRequirements,
    cargo?.constraintText,
    cargo?.nonStack,
    cargo?.nonStackable,
    cargo?.keepUpright,
    cargo?.upright,
    cargo?.noRotate,
    cargo?.packageInfo?.remark,
    cargo?.packageInfo?.notes,
    cargo?.packageInfo?.handlingRequirements
  ].filter(Boolean).join(" ");
}

function firstConstraintBoolean(...values) {
  for (const value of values) {
    const parsed = constraintBoolean(value);
    if (parsed !== null) return parsed;
  }
  return null;
}

export function constraintBoolean(value) {
  if (value === true || value === 1) return true;
  if (value === false || value === 0) return false;
  const text = String(value ?? "").trim().toLowerCase();
  if (!text) return null;
  if (["1", "true", "yes", "y", "\u662f", "\u6709", "\u9700\u8981", "\u5fc5\u9700", "\u221a", "\u2713"].includes(text)) return true;
  if (["0", "false", "no", "n", "\u5426", "\u65e0", "\u4e0d\u9700\u8981", "\u00d7", "\u2715"].includes(text)) return false;
  return null;
}
