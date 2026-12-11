export interface StudentLookupFields {
  firstName?: string | null;
  middleInitial?: string | null;
  lastName?: string | null;
  suffix?: string | null;
  studentNumber?: string | null;
}

function normalizeLookupPart(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Full-name spellings a student may reasonably type. Middle initials and
 * suffixes are optional so "Juan Dela Cruz" still matches a student stored as
 * "Juan M. Dela Cruz Jr.".
 */
export function studentLookupNames(student: StudentLookupFields): string[] {
  const first = student.firstName?.trim() ?? "";
  const middle = (student.middleInitial ?? "").trim().replace(/\.$/, "");
  const last = student.lastName?.trim() ?? "";
  const suffix = (student.suffix ?? "").trim().replace(/\.$/, "");
  const join = (...parts: string[]) =>
    parts.filter((part) => part.length > 0).join(" ");

  return [
    join(first, middle, last, suffix),
    join(first, last, suffix),
    join(first, middle, last),
    join(first, last),
  ];
}

/**
 * Exact full-name or student-number match, ignoring case, extra whitespace
 * and punctuation. Partial strings deliberately do not match so the student
 * directory cannot be browsed by typing a single letter.
 */
export function matchesStudentLookup(
  student: StudentLookupFields,
  query: string,
): boolean {
  const normalizedQuery = normalizeLookupPart(query);
  if (!normalizedQuery) return false;

  if (normalizeLookupPart(student.studentNumber ?? "") === normalizedQuery) {
    return true;
  }

  return studentLookupNames(student).some(
    (name) => normalizeLookupPart(name) === normalizedQuery,
  );
}
