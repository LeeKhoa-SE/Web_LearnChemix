export type StudyGroupStatus = "ACTIVE" | "ARCHIVED" | "LOCKED";

export type GroupMemberRole = "OWNER" | "MODERATOR" | "MEMBER";

export type GroupMembershipStatus = "PENDING" | "ACTIVE" | "REJECTED" | "LEFT";

export type AssignmentType = "QUIZ" | "LESSON" | "GAME_LEVEL" | "EXPERIMENT";

export type AssignmentStatus = "OPEN" | "CLOSED";

export type AssignmentSubmissionStatus =
  | "NOT_STARTED"
  | "IN_PROGRESS"
  | "SUBMITTED"
  | "LATE";

export interface StudyGroupSummaryDto {
  id: string;
  name: string;
  codeBadge: string;
  gradeId: string;
  gradeCode: string;
  gradeName: string;
  focusTopicId: string | null;
  focusTopicTitle: string | null;
  inviteCode: string | null;
  isPrivate: boolean;
  maxMembers: number;
  activeMembersCount: number;
  pendingMembersCount: number;
  isChatLocked: boolean;
  requireMemberApproval: boolean;
  autoRemindDue: boolean;
  ownerId: string;
  ownerDisplayName: string;
  status: StudyGroupStatus;
  myRole: GroupMemberRole | null;
  myMembershipStatus: GroupMembershipStatus | null;
  openAssignmentsCount: number;
  createdAt: string;
}

export interface GroupMemberItemDto {
  id: string;
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  gradeName: string | null;
  memberRole: GroupMemberRole;
  membershipStatus: GroupMembershipStatus;
  groupXp: number;
  joinedAt: string;
}

export interface GroupAssignmentItemDto {
  id: string;
  groupId: string;
  groupName: string;
  teacherId: string;
  teacherDisplayName: string;
  assignmentType: AssignmentType;
  targetId: string;
  targetTitle: string;
  targetHref: string;
  title: string;
  instructions: string | null;
  maxAttempts: number;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  dueAt: string | null;
  showAnswersAfterDue: boolean;
  status: AssignmentStatus;
  submittedCount: number;
  totalStudentsCount: number;
  createdAt: string;
}

export interface StudentAssignmentItemDto {
  assignmentId: string;
  groupId: string;
  groupName: string;
  assignmentType: AssignmentType;
  targetId: string;
  targetTitle: string;
  targetHref: string;
  title: string;
  instructions: string | null;
  maxAttempts: number;
  attemptsUsed: number;
  dueAt: string | null;
  showAnswersAfterDue: boolean;
  assignmentStatus: AssignmentStatus;
  submissionStatus: AssignmentSubmissionStatus;
  score10: number | null;
  submittedAt: string | null;
  teacherFeedback: string | null;
}

export interface StudyGroupDetailDto extends StudyGroupSummaryDto {
  members: GroupMemberItemDto[];
  assignments: GroupAssignmentItemDto[];
}

export interface TeacherClassGradebookStudentRowDto {
  studentId: string;
  displayName: string;
  avatarUrl: string | null;
  averageScore10: number | null;
  submittedCount: number;
  lateCount: number;
  totalAssignments: number;
  submissions: Array<{
    submissionId: string | null;
    assignmentId: string;
    status: AssignmentSubmissionStatus;
    score10: number | null;
    submittedAt: string | null;
    teacherFeedback: string | null;
  }>;
}

export interface TeacherClassGradebookDto {
  group: StudyGroupSummaryDto;
  pendingMembers: GroupMemberItemDto[];
  assignments: GroupAssignmentItemDto[];
  students: TeacherClassGradebookStudentRowDto[];
}

export interface TeacherAssignableTargetsDto {
  quizzes: Array<{
    id: string;
    title: string;
    gradeName: string;
    questionCount: number;
  }>;
  lessons: Array<{
    id: string;
    slug: string;
    title: string;
    gradeName: string;
  }>;
  gameLevels: Array<{
    id: string;
    slug: string;
    title: string;
    gradeName: string;
  }>;
  experiments: Array<{
    id: string;
    slug: string;
    title: string;
    gradeName: string;
  }>;
}

export interface GradebookExportJobDto {
  jobId: string;
  groupId: string;
  status: "QUEUED" | "PROCESSING" | "COMPLETED" | "FAILED";
  downloadUrl: string | null;
  expiresAt: string | null;
  fileName: string | null;
  errorMessage: string | null;
}
