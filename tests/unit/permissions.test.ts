import { describe, expect, it } from "vitest";
import { PERMISSIONS, permissionsOf, roleCan } from "@/modules/authorization/permissions";
import { inBranchScope } from "@/server/tenant/school-context";

// ADR 0004 and CONTEXT.md: one role per membership, permissions fixed in code.

describe("role permissions", () => {
  it("lets School Administrators do everything except teach", () => {
    const missing = PERMISSIONS.filter((p) => !roleCan("SCHOOL_ADMIN", p));
    expect(missing).toEqual(["attendance.record", "grade.enter"]);
  });

  it("keeps each other role to its own job", () => {
    expect(roleCan("REGISTRAR", "enrollment.manage")).toBe(true);
    expect(roleCan("REGISTRAR", "payment.record")).toBe(false);
    expect(roleCan("ACCOUNTANT", "payment.record")).toBe(true);
    expect(roleCan("ACCOUNTANT", "grade.enter")).toBe(false);
    expect(roleCan("TEACHER", "attendance.record")).toBe(true);
    expect(roleCan("TEACHER", "academic.manage")).toBe(false);
    expect(roleCan("TEACHER", "grade.publish")).toBe(false);
  });

  it("only grants permissions that exist", () => {
    for (const role of ["SCHOOL_ADMIN", "REGISTRAR", "ACCOUNTANT", "TEACHER"] as const) {
      for (const p of permissionsOf(role)) expect(PERMISSIONS).toContain(p);
    }
  });
});

describe("inBranchScope", () => {
  it("treats an empty Branch list as School-wide", () => {
    expect(inBranchScope({ branchIds: [] }, "any")).toBe(true);
    expect(inBranchScope({ branchIds: ["a"] }, "a")).toBe(true);
    expect(inBranchScope({ branchIds: ["a"] }, "b")).toBe(false);
  });
});
