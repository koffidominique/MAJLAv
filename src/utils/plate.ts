/** Uppercase alphanumeric key used to compare plates across local records. */
export function normalizePlateKey(plate: string): string {
  return plate.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** Display form for a user-provided plate: trimmed, uppercased, single spaces. */
export function formatCleanPlate(plate: string): string {
  return plate.trim().toUpperCase().replace(/\s+/g, ' ');
}

