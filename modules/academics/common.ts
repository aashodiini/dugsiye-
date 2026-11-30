import "server-only";
import { dbErrorCode } from "@/server/database/errors";
import type { SchoolContext } from "@/server/tenant/school-context";

// Shared by the academic-structure services: the error type the UI maps to
// messages, the permission check, and the translation of database rule
// violations into those errors.

export class AcademicError extends Error {
  constructor(public readonly code: string) {
    super(code);
  }
}

export type AcademicCtx = Pick<SchoolContext, "school" | "can">;

export function requireManage(ctx: AcademicCtx): void {
  if (!ctx.can("academic.manage")) throw new AcademicError("FORBIDDEN");
}

// Re-throws AcademicErrors as they are; turns Postgres rule violations into
// AcademicErrors; anything else is a bug and propagates unchanged.
export function translateDbError(error: unknown): never {
  if (error instanceof AcademicError) throw error;
  switch (dbErrorCode(error)) {
    case "23P01":
      throw new AcademicError("DATES_OVERLAP");
    case "23514":
      throw new AcademicError(String(error).includes("TERM_OUTSIDE_YEAR") ? "TERM_OUTSIDE_YEAR" : "INVALID_INPUT");
    case "23505":
      throw new AcademicError("NAME_TAKEN");
    case "23503":
      throw new AcademicError("IN_USE");
  }
  throw error;
}
