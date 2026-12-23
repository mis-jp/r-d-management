export type KelinExchangeCandidate = {
  role: string;
  email: string;
  employeeId?: string | null;
};

function normalizeEmail(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

function normalizeEmployeeId(value: string | null | undefined): string {
  return (value ?? "").trim().toUpperCase();
}

/// Pick the R&D user for a KelinConnect login.
/// Prefer a unique employee-ID match, then a unique email match.
/// Never upgrade a member to Admin just because another matched row is Admin.
export function chooseKelinExchangeUser<T extends KelinExchangeCandidate>(
  active: T[],
  input: { emails: string[]; employeeIds: string[] },
): T | null {
  if (active.length === 0) return null;

  const employeeIds = new Set(
    input.employeeIds.map(normalizeEmployeeId).filter(Boolean),
  );
  const emails = new Set(input.emails.map(normalizeEmail).filter(Boolean));

  const byEmployeeId = active.filter((row) =>
    employeeIds.has(normalizeEmployeeId(row.employeeId)),
  );
  if (byEmployeeId.length === 1) return byEmployeeId[0] ?? null;
  if (byEmployeeId.length > 1) return null;

  const byEmail = active.filter((row) => emails.has(normalizeEmail(row.email)));
  if (byEmail.length === 1) return byEmail[0] ?? null;
  if (active.length === 1) return active[0] ?? null;
  return null;
}
