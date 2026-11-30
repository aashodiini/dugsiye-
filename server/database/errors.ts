import "server-only";

// The Postgres SQLSTATE behind a Prisma error (for example "23P01" for an
// exclusion-constraint violation), or null. With the pg driver adapter the code
// can sit on the error itself, in meta, or on a nested cause, so look in each.
// Prisma's own P2002 (unique) and P2003 (foreign key) are mapped to SQLSTATEs.

const PRISMA_TO_SQLSTATE: Record<string, string> = { P2002: "23505", P2003: "23503", P2004: "23514" };

export function dbErrorCode(error: unknown): string | null {
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    const e = current as Record<string, unknown>;
    for (const value of [e.code, e.originalCode, (e.meta as Record<string, unknown> | undefined)?.code]) {
      if (typeof value === "string") {
        if (PRISMA_TO_SQLSTATE[value]) return PRISMA_TO_SQLSTATE[value];
        if (/^[0-9A-Z]{5}$/.test(value) && !value.startsWith("P")) return value;
      }
    }
    const meta = e.meta as Record<string, unknown> | undefined;
    current = e.cause ?? meta?.driverAdapterError ?? (meta?.driverAdapterError as Record<string, unknown> | undefined);
  }
  return null;
}
