/** Brings a field into view and focuses it. False when it is not on the page. */
export function showField(id: string): boolean {
  const field = document.getElementById(id);
  if (!field) return false;
  field.scrollIntoView({ block: "center" });
  field.focus({ preventScroll: true });
  return true;
}
