export interface PublicHighlightTopicDto {
  id: string;
  gradeId: string;
  gradeCode: string;
  gradeName: string;
  slug: string;
  title: string;
  description: string | null;
  publishedLessonCount: number;
  publishedExperimentCount: number;
  publishedGameLevelCount: number;
}

export interface PublicHighlightGradeDto {
  id: string;
  code: string;
  name: string;
  displayOrder: number;
  topics: PublicHighlightTopicDto[];
}

export interface PublicHighlightsDto {
  counts: {
    publishedLessons: number;
    publishedExperiments: number;
    publishedGameLevels: number;
    gradesCovered: number;
  };
  grades: PublicHighlightGradeDto[];
  generatedAt: string;
}

export interface SupportContactResponseDto {
  accepted: true;
  referenceId: string;
  category:
    | "ACCOUNT"
    | "LESSON_CONTENT"
    | "GAME_XP"
    | "SAFETY_REPORT"
    | "PRIVACY_DATA"
    | "OTHER";
  deliveryMode: "RESEND" | "DEV_FALLBACK";
  submittedAt: string;
}

export interface UserDataExportDto {
  exportedAt: string;
  policyVersion: string;
  profile: {
    id: string;
    email: string;
    displayName: string;
    dateOfBirth: string | null;
    status: string;
    grade: { code: string; name: string } | null;
    roles: string[];
    termsVersion: string | null;
    termsAcceptedAt: string | null;
    createdAt: string;
  };
  preferences: {
    weeklyGoalMinutes: number;
    showOnGlobalLeaderboard: boolean;
    notifyStudyReminder: boolean;
    notifyGroupActivity: boolean;
  } | null;
  parentalConsents: Array<{
    id: string;
    guardianEmail: string;
    consentStatus: string;
    policyVersion: string;
    verifiedAt: string | null;
    revokedAt: string | null;
    createdAt: string;
  }>;
  teacherProfile: {
    schoolName: string;
    province: string;
    verificationStatus: string;
    verifiedAt: string | null;
  } | null;
  streak: {
    currentStreakDays: number;
    longestStreakDays: number;
    totalXp: number;
    lastStudyDate: string | null;
  } | null;
  lessonProgress: Array<{
    lessonId: string;
    lessonSlug: string;
    lessonTitle: string;
    progressPercent: number;
    status: string;
    completedAt: string | null;
    updatedAt: string;
  }>;
  experimentViews: Array<{
    experimentId: string;
    experimentSlug: string;
    experimentTitle: string;
    lastStepOrder: number;
    isCompleted: boolean;
    watchSeconds: number;
    lastViewedAt: string;
  }>;
  gameSessions: Array<{
    sessionId: string;
    levelTitle: string;
    status: string;
    correctCount: number;
    totalSteps: number;
    starsEarned: number;
    earnedXp: number;
    totalXpAwarded: number;
    startedAt: string;
    completedAt: string | null;
  }>;
  quizAttempts: Array<{
    attemptId: string;
    quizId: string;
    quizTitle: string;
    quizSource: string;
    status: string;
    correctCount: number;
    totalQuestions: number;
    score10: number;
    xpAwarded: number;
    startedAt: string;
    submittedAt: string | null;
  }>;
  xpTransactions: Array<{
    id: string;
    sourceType: string;
    xpDelta: number;
    note: string | null;
    createdAt: string;
  }>;
  aiConversations: Array<{
    id: string;
    title: string;
    createdAt: string;
    messages: Array<{
      senderRole: string;
      content: string;
      wasBlocked: boolean;
      blockReason: string | null;
      createdAt: string;
    }>;
  }>;
}

export interface DeleteAccountResponseDto {
  deleted: true;
  userId: string;
  anonymizedAt: string;
}
