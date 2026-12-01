type Failed = { field?: string; fields?: Record<string, string> } | null;

/**
 * The editor steps that hold a problem from the last save. They are never shown as done, whatever
 * else is filled in (QA #52). Shared by the product, course and coaching editors.
 */
export function stepsWithErrors<Step extends string>(failed: Failed, stepOf: (field: string | undefined) => Step | null): Set<Step> {
  const fields = failed ? [...Object.keys(failed.fields ?? {}), ...(failed.field ? [failed.field] : [])] : [];
  return new Set(fields.flatMap((field) => stepOf(field) ?? []));
}

/** The same steps, with the ones that have a problem not done. */
export function notDoneWithErrors<Step extends string>(done: Record<Step, boolean>, problems: ReadonlySet<Step>): Record<Step, boolean> {
  const result = { ...done };
  for (const step of problems) result[step] = false;
  return result;
}
