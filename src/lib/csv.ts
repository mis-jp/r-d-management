export type CsvCell = string | number | boolean | null | undefined;

/**
 * Escapes one CSV cell. Values starting with a spreadsheet formula trigger
 * (=, +, -, @, tab, CR) are prefixed with an apostrophe so Excel/Sheets
 * never evaluates user-entered names or titles as formulas.
 */
export function escapeCsvCell(value: CsvCell): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  let text = value;
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(rows: CsvCell[][]): string {
  return rows.map((row) => row.map(escapeCsvCell).join(",")).join("\r\n") + "\r\n";
}
