/** Margen para pagos que se firmaron justo al vencer el precio fijo. */
export const GRACE_MS = 2 * 60_000;

/** Quita caracteres invisibles y de inversión de texto, que sirven para disfrazar nombres. */
export function clean(s: unknown, max: number) {
  return String(s ?? "")
    .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁩﻿]/g, "")
    .trim()
    .slice(0, max);
}
