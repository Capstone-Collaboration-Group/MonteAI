// packages/api/src/annotation/roles.ts

/**
 * Profile roles that hold comment-approval power on a thesis version.
 *
 * Their own comments are approved the instant they're written (their own
 * approval) and stay editable afterwards; comments authored by everyone else
 * wait for an approver and are frozen for editing once published.
 */
export const APPROVING_ROLES: ReadonlySet<string> = new Set([
    "Admin",
    "ProgramHead",
]);
