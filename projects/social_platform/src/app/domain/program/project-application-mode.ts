/** @format */

/** Older program responses omit the mode. Explicit non-project modes are unsupported. */
export function isProjectApplicationMode(mode: unknown): boolean {
  return mode === undefined || mode === "legacy_project";
}

export const unsupportedProjectApplicationMode = "Заявки этой программы недоступны.";
