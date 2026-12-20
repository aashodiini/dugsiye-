// What each school role may do (ADR 0004). Fixed in code: changing a role's
// permissions is a reviewed code change, never a database edit. Permission
// keys follow the specification (§3.2). A permission is necessary but not
// sufficient: services still check scope (Branch, teacher assignment, ...).

export const PERMISSIONS = [
  // School structure
  "academic.read",
  "academic.manage", // years, terms, class levels, subjects, sections
  "calendar.manage",
  // People
  "user.read",
  "user.invite",
  "user.deactivate",
  "teacher.assign",
  // Students
  "student.read",
  "student.create",
  "student.update",
  "student.export",
  "student.transfer", // between Branches: School Administrators only
  "enrollment.manage",
  // Attendance
  "attendance.read",
  "attendance.record",
  "attendance.correct",
  // Examinations
  "assessment.manage",
  "grade.enter",
  "grade.review",
  "grade.publish",
  // Finance
  "fee.manage",
  "invoice.create",
  "payment.record",
  "payment.reverse", // School Administrators only, like the next two
  "invoice.adjust",
  "arrangement.approve",
  "finance.report.read",
  // Imports and audit
  "import.upload",
  "import.commit",
  "audit.read",
] as const;

export type Permission = (typeof PERMISSIONS)[number];
export type SchoolRole = "SCHOOL_ADMIN" | "REGISTRAR" | "ACCOUNTANT" | "TEACHER";

const ROLE_PERMISSIONS: Record<SchoolRole, readonly Permission[]> = {
  // Runs the School: everything at School level. School Administrators are
  // School-wide (ADR 0004) but cannot teach (CONTEXT.md: Teacher assignment),
  // so they review and publish grades but don't enter them or mark lessons.
  SCHOOL_ADMIN: PERMISSIONS.filter((p) => p !== "attendance.record" && p !== "grade.enter"),
  REGISTRAR: [
    "academic.read",
    "user.read",
    "student.read",
    "student.create",
    "student.update",
    "student.export",
    "enrollment.manage",
    "attendance.read",
    "import.upload",
    "import.commit",
  ],
  ACCOUNTANT: [
    "academic.read",
    "student.read",
    "fee.manage",
    "invoice.create",
    "payment.record",
    "finance.report.read",
  ],
  // Limited further to their own sections and subjects by the services.
  TEACHER: ["academic.read", "student.read", "attendance.read", "attendance.record", "assessment.manage", "grade.enter"],
};

export function roleCan(role: SchoolRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function permissionsOf(role: SchoolRole): readonly Permission[] {
  return ROLE_PERMISSIONS[role];
}
