import { useEffect, useMemo, useState } from "react";
import { UserMinus, UserPlus, Search } from "lucide-react";
import type {
  ResearchGroupInvitationDto,
  ResearchGroupMemberDto,
  ResearchGroupResponseDto,
  StudentResponseDto,
} from "@monteai/types";
import type { StudentService } from "@monteai/api";
import { useStudentDirectory } from "@monteai/hooks";
import { fullNameHelper, matchesStudentLookup } from "@monteai/utils";
import { Button, Input } from "../../index";
import { Badge, ConfirmDialog } from "../common";
import { Drawer } from "../common/Drawer";
import { DrawerHeader } from "../common/DrawerHeader";

export interface ResearchGroupMembersPanelProps {
  open: boolean;
  group: ResearchGroupResponseDto | null;
  /** Enables server-side directory search (name or student number). */
  studentService?: StudentService;
  /**
   * When set (students), only classmates in this program can be invited.
   * Program Heads and Admins may invite across programs.
   */
  leaderProgram?: string;
  /**
   * Students: reveal a classmate only after an exact full-name or
   * student-number lookup. Staff keep the browsable directory.
   */
  exactSearch?: boolean;
  busy?: boolean;
  canManage?: boolean;
  /** Pending invitations for this group (leader view). */
  invitations?: ResearchGroupInvitationDto[];
  /** Full student list — used to resolve invitee names for pending rows. */
  students?: StudentResponseDto[];
  onSendInvitation: (studentId: string) => void;
  onRemoveMember: (studentId: string) => void;
  onCancelInvitation?: (studentId: string) => void;
  onClose: () => void;
}

export function ResearchGroupMembersPanel({
  open,
  group,
  studentService,
  leaderProgram,
  exactSearch = false,
  busy = false,
  canManage = false,
  invitations = [],
  students = [],
  onSendInvitation,
  onRemoveMember,
  onCancelInvitation,
  onClose,
}: ResearchGroupMembersPanelProps) {
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [pending, setPending] = useState<
    | { kind: "add"; student: StudentResponseDto }
    | { kind: "remove"; member: ResearchGroupMemberDto }
    | null
  >(null);

  // Debounce so we query the directory only after the user pauses typing.
  useEffect(() => {
    const handle = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(handle);
  }, [search]);

  const { data: directory = [], isFetching } = useStudentDirectory(
    open ? studentService : undefined,
    debounced,
    leaderProgram,
    exactSearch,
  );

  const memberIds = useMemo(
    () => new Set(group?.members.map((member) => member.id) ?? []),
    [group],
  );

  const pendingIds = useMemo(
    () => new Set(invitations.map((invitation) => invitation.studentId)),
    [invitations],
  );

  const invitable = useMemo(
    () =>
      directory.filter(
        (student) =>
          !memberIds.has(student.id) &&
          !pendingIds.has(student.id) &&
          !student.researchGroup &&
          student.position.toLowerCase() !== "leader" &&
          // Defence in depth: the server also enforces exact mode for
          // students, but never render a partial-match row.
          (!exactSearch || matchesStudentLookup(student, debounced)),
      ),
    [directory, memberIds, pendingIds, exactSearch, debounced],
  );

  // Invitee display names for the pending list (falls back to the raw id).
  const studentById = useMemo(() => {
    const map = new Map<string, StudentResponseDto>();
    for (const student of students) map.set(student.id, student);
    return map;
  }, [students]);

  const isFull = (group?.members.length ?? 0) >= 8;

  const pendingName = pending
    ? pending.kind === "add"
      ? fullNameHelper(
          pending.student.firstName,
          pending.student.middleInitial,
          pending.student.lastName,
          pending.student.suffix,
        )
      : pending.member.name || pending.member.studentNumber || pending.member.id
    : "";

  const confirmInvite = () => {
    if (pending?.kind === "add") onSendInvitation(pending.student.id);
    setPending(null);
  };

  const confirmRemove = () => {
    if (pending?.kind === "remove") onRemoveMember(pending.member.id);
    setPending(null);
  };

  return (
    <>
      <Drawer isOpen={open} onClose={onClose} position="right" size="lg">
        <DrawerHeader onClose={onClose}>
          <div>
            <p className="text-lg font-semibold text-on-surface">
              {group?.groupName ?? "Group"} — members
            </p>
            <p className="mt-0.5 text-xs font-normal text-on-surface-variant">
              A research group may have up to eight students, including the
              leader.
            </p>
          </div>
        </DrawerHeader>

        <div className="flex-1 space-y-6 overflow-y-auto p-6">
          {group && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-outline-variant bg-surface-container-low p-4">
              <div>
                <p className="text-sm font-semibold text-on-surface">
                  {group.researchTitle}
                </p>
                <p className="mt-0.5 text-xs text-on-surface-variant">
                  {group.institute || "Institute not specified"}
                </p>
              </div>
              <Badge variant={isFull ? "defense" : "surface"} dot>
                {group.members.length}/8
              </Badge>
            </div>
          )}

          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-on-surface">
              Current members
            </h3>
            {group && group.members.length > 0 ? (
              <ul className="divide-y divide-outline-variant rounded-xl border border-outline-variant">
                {group.members.map((member) => (
                  <li
                    key={member.id}
                    className="flex items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-on-surface">
                        {member.name || member.studentNumber || member.id}
                      </p>
                      <p className="text-xs text-on-surface-variant">
                        {member.position}
                        {member.program ? ` — ${member.program}` : ""}
                      </p>
                    </div>
                    {canManage && member.id !== group.leaderId && (
                      <Button
                        variant="ghost"
                        className="shrink-0 px-2 py-1 text-xs text-error hover:text-error"
                        disabled={busy}
                        onClick={() => setPending({ kind: "remove", member })}
                        aria-label={`Remove ${member.name || member.id}`}
                      >
                        <span className="flex items-center gap-1.5">
                          <UserMinus className="h-3.5 w-3.5" /> Remove
                        </span>
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-on-surface-variant">
                No members assigned yet.
              </p>
            )}
          </section>

          {canManage && invitations.length > 0 && (
            <section className="space-y-3">
              <h3 className="text-sm font-semibold text-on-surface">
                Pending invitations
              </h3>
              <ul className="divide-y divide-outline-variant rounded-xl border border-outline-variant">
                {invitations.map((invitation) => {
                  const invitee = studentById.get(invitation.studentId);
                  const displayName =
                    invitation.studentName ||
                    (invitee
                      ? fullNameHelper(
                          invitee.firstName,
                          invitee.middleInitial,
                          invitee.lastName,
                          invitee.suffix,
                        )
                      : invitation.studentId);
                  const displayNumber =
                    invitation.studentNumber ||
                    invitee?.studentNumber ||
                    "Invitation pending";
                  return (
                    <li
                      key={invitation.id}
                      className="flex items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-on-surface">
                          {displayName}
                        </p>
                        <p className="text-xs text-on-surface-variant">
                          {displayNumber}
                        </p>
                      </div>
                      <Button
                        variant="ghost"
                        className="shrink-0 px-2 py-1 text-xs text-error hover:text-error"
                        disabled={busy}
                        onClick={() => onCancelInvitation?.(invitation.studentId)}
                        aria-label={`Cancel invitation for ${displayName}`}
                      >
                        <span className="flex items-center gap-1.5">
                          <UserMinus className="h-3.5 w-3.5" /> Cancel
                        </span>
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {canManage && (
            <section className="space-y-3">
              <h3 className="text-sm font-semibold text-on-surface">
                Invite a student
              </h3>
              {isFull ? (
                <p className="rounded-xl border border-outline-variant bg-surface-container-low p-4 text-sm text-on-surface-variant">
                  This group is full (8/8). Remove a member before inviting
                  another student.
                </p>
              ) : (
                <>
                  <p className="text-xs text-on-surface-variant">
                    {exactSearch
                      ? "Enter a classmate's exact full name or student number. Classmates are only revealed when you look them up."
                      : leaderProgram
                        ? `Search among students in ${leaderProgram} by name or student number.`
                        : "Search by full name or student number."}
                  </p>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-on-surface-variant" />
                    <Input
                      className="border-outline/30 pl-9 focus:border-primary focus:ring-primary/20"
                      placeholder={
                        exactSearch
                          ? "Enter exact full name or student number"
                          : "Search name or student number..."
                      }
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      aria-label="Search students to invite"
                    />
                  </div>

                  {exactSearch && !debounced ? (
                    <p className="rounded-xl border border-outline-variant bg-surface-container-low p-4 text-sm text-on-surface-variant">
                      Enter the student&apos;s exact full name or student number
                      to find a classmate.
                    </p>
                  ) : isFetching && directory.length === 0 ? (
                    <p className="text-sm text-on-surface-variant">
                      Searching…
                    </p>
                  ) : invitable.length === 0 ? (
                    <p className="text-sm text-on-surface-variant">
                      {debounced
                        ? exactSearch
                          ? "No available classmate matches that exact full name or student number."
                          : "No matching students found."
                        : "No other students are available to invite."}
                    </p>
                  ) : (
                    <ul className="divide-y divide-outline-variant rounded-xl border border-outline-variant">
                      {invitable.map((student) => (
                        <li
                          key={student.id}
                          className="flex items-center justify-between gap-3 px-4 py-3"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-on-surface">
                              {fullNameHelper(
                                student.firstName,
                                student.middleInitial,
                                student.lastName,
                                student.suffix,
                              )}
                            </p>
                            <p className="text-xs text-on-surface-variant">
                              {student.studentNumber}
                              {student.program ? ` — ${student.program}` : ""}
                            </p>
                          </div>
                          <Button
                            variant="ghost"
                            className="shrink-0 px-2 py-1 text-xs"
                            disabled={busy}
                            onClick={() => setPending({ kind: "add", student })}
                            aria-label={`Invite ${student.firstName} ${student.lastName}`}
                          >
                            <span className="flex items-center gap-1.5">
                              <UserPlus className="h-3.5 w-3.5" /> Invite
                            </span>
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </section>
          )}
        </div>
      </Drawer>

      <ConfirmDialog
        open={pending !== null}
        variant={pending?.kind === "remove" ? "danger" : "success"}
        title={
          pending?.kind === "remove" ? "Remove member?" : "Invite student?"
        }
        description={
          pending?.kind === "remove"
            ? `Remove ${pendingName} from ${group?.groupName ?? "this group"}? This frees a slot for another student.`
            : `Invite ${pendingName} to ${group?.groupName ?? "this group"}? They will receive an invitation and must accept before joining.`
        }
        confirmLabel={
          pending?.kind === "remove" ? "Confirm Remove" : "Confirm Invite"
        }
        loading={busy}
        onConfirm={pending?.kind === "remove" ? confirmRemove : confirmInvite}
        onCancel={() => setPending(null)}
      />
    </>
  );
}
