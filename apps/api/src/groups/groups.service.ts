import { randomBytes } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type {
  ApiSuccessResponse,
  GroupMemberItemDto,
  StudyGroupDetailDto,
  StudyGroupSummaryDto,
} from "@learnchemix/api-contracts";
import {
  API_ERROR_CODES,
  type CreateStudyGroupRequest,
  type DecideGroupMemberRequest,
  type GroupsListQuery,
  type JoinGroupByCodeRequest,
  type UpdateGroupSettingsRequest,
} from "@learnchemix/shared-validation";
import {
  AssignmentStatus,
  GroupMemberRole,
  GroupMembershipStatus,
  Prisma,
  StudyGroupStatus,
} from "@prisma/client";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import { PrismaService } from "../database/database.module";

const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateSecureInviteCode(length = 10): string {
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += INVITE_ALPHABET[bytes[i]! % INVITE_ALPHABET.length];
  }
  return out;
}

const GROUP_SUMMARY_INCLUDE = {
  grade: { select: { code: true, name: true } },
  focusTopic: { select: { title: true } },
  owner: { select: { displayName: true } },
  members: {
    select: {
      userId: true,
      memberRole: true,
      membershipStatus: true,
    },
  },
  assignments: {
    where: { status: AssignmentStatus.OPEN },
    select: { id: true },
  },
} as const;

type GroupSummaryRecord = Prisma.StudyGroupGetPayload<{
  include: typeof GROUP_SUMMARY_INCLUDE;
}>;

@Injectable()
export class GroupsService {
  constructor(private readonly prisma: PrismaService) {}

  toSummaryDto(
    group: GroupSummaryRecord,
    viewerUserId: string,
  ): StudyGroupSummaryDto {
    const activeMembersCount = group.members.filter(
      (m) => m.membershipStatus === GroupMembershipStatus.ACTIVE,
    ).length;
    const pendingMembersCount = group.members.filter(
      (m) => m.membershipStatus === GroupMembershipStatus.PENDING,
    ).length;
    const myMember = group.members.find((m) => m.userId === viewerUserId);
    const isOwnerOrMod =
      group.ownerId === viewerUserId ||
      myMember?.memberRole === GroupMemberRole.MODERATOR;

    return {
      id: group.id,
      name: group.name,
      codeBadge: group.codeBadge,
      gradeId: group.gradeId,
      gradeCode: group.grade.code,
      gradeName: group.grade.name,
      focusTopicId: group.focusTopicId,
      focusTopicTitle: group.focusTopic?.title ?? null,
      // Chỉ chủ lớp/nhóm hoặc thành viên ACTIVE mới nhìn thấy mã mời
      inviteCode:
        isOwnerOrMod ||
        myMember?.membershipStatus === GroupMembershipStatus.ACTIVE
          ? group.inviteCode
          : null,
      isPrivate: group.isPrivate,
      maxMembers: group.maxMembers,
      activeMembersCount,
      pendingMembersCount,
      isChatLocked: group.isChatLocked,
      requireMemberApproval: group.requireMemberApproval,
      autoRemindDue: group.autoRemindDue,
      ownerId: group.ownerId,
      ownerDisplayName: group.owner.displayName,
      status: group.status,
      myRole: myMember?.memberRole ?? null,
      myMembershipStatus: myMember?.membershipStatus ?? null,
      openAssignmentsCount: group.assignments.length,
      createdAt: group.createdAt.toISOString(),
    };
  }

  async listMyGroups(
    user: AuthenticatedUser,
    query: GroupsListQuery,
  ): Promise<ApiSuccessResponse<StudyGroupSummaryDto[]>> {
    const where: Prisma.StudyGroupWhereInput = {
      status: { not: StudyGroupStatus.ARCHIVED },
      members: {
        some: {
          userId: user.userId,
          membershipStatus: {
            in: [GroupMembershipStatus.ACTIVE, GroupMembershipStatus.PENDING],
          },
        },
      },
      ...(query.gradeId ? { gradeId: query.gradeId } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: "insensitive" } },
              { codeBadge: { contains: query.search, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const skip = (query.page - 1) * query.limit;
    const [total, rows] = await Promise.all([
      this.prisma.studyGroup.count({ where }),
      this.prisma.studyGroup.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: query.limit,
        include: GROUP_SUMMARY_INCLUDE,
      }),
    ]);

    return {
      data: rows.map((row) => this.toSummaryDto(row, user.userId)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async createGroup(
    user: AuthenticatedUser,
    body: CreateStudyGroupRequest,
  ): Promise<StudyGroupSummaryDto> {
    await this.assertGradeAndOptionalTopic(
      body.gradeId,
      body.focusTopicId ?? null,
    );

    const inviteCode = await this.generateUniqueInviteCode();

    const created = await this.prisma.studyGroup.create({
      data: {
        name: body.name,
        codeBadge: body.codeBadge.toUpperCase(),
        gradeId: body.gradeId,
        focusTopicId: body.focusTopicId ?? null,
        inviteCode,
        isPrivate: true,
        maxMembers: body.maxMembers,
        isChatLocked: body.isChatLocked,
        requireMemberApproval: body.requireMemberApproval,
        autoRemindDue: body.autoRemindDue,
        ownerId: user.userId,
        status: StudyGroupStatus.ACTIVE,
        members: {
          create: {
            userId: user.userId,
            memberRole: GroupMemberRole.OWNER,
            membershipStatus: GroupMembershipStatus.ACTIVE,
          },
        },
      },
      include: GROUP_SUMMARY_INCLUDE,
    });

    return this.toSummaryDto(created, user.userId);
  }

  async joinByInviteCode(
    user: AuthenticatedUser,
    body: JoinGroupByCodeRequest,
  ): Promise<{
    group: StudyGroupSummaryDto;
    membershipStatus: GroupMembershipStatus;
  }> {
    const target = await this.prisma.studyGroup.findUnique({
      where: { inviteCode: body.inviteCode },
      select: { id: true },
    });
    if (!target) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Mã mời không tồn tại hoặc đã bị thu hồi.",
      });
    }

    const membershipStatus = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          status: StudyGroupStatus;
          max_members: number;
          require_member_approval: boolean;
        }>
      >`
        SELECT id, status, max_members, require_member_approval
        FROM study_groups
        WHERE id = ${target.id}::uuid
        FOR UPDATE
      `;
      const group = locked[0];
      if (!group || group.status !== StudyGroupStatus.ACTIVE) {
        throw new ForbiddenException({
          code: API_ERROR_CODES.FORBIDDEN,
          message: "Nhóm/lớp học này hiện đã khóa hoặc ngừng hoạt động.",
        });
      }

      const existing = await tx.groupMember.findUnique({
        where: {
          groupId_userId: { groupId: group.id, userId: user.userId },
        },
      });

      if (existing) {
        if (existing.membershipStatus === GroupMembershipStatus.ACTIVE) {
          return GroupMembershipStatus.ACTIVE;
        }
        if (existing.membershipStatus === GroupMembershipStatus.PENDING) {
          return GroupMembershipStatus.PENDING;
        }
      }

      const activeCount = await tx.groupMember.count({
        where: {
          groupId: group.id,
          membershipStatus: GroupMembershipStatus.ACTIVE,
        },
      });
      if (activeCount >= group.max_members) {
        throw new ConflictException({
          code: API_ERROR_CODES.CONFLICT,
          message: `Nhóm/lớp học đã đạt sĩ số tối đa (${group.max_members} thành viên).`,
        });
      }

      const nextStatus = group.require_member_approval
        ? GroupMembershipStatus.PENDING
        : GroupMembershipStatus.ACTIVE;

      if (existing) {
        await tx.groupMember.update({
          where: { id: existing.id },
          data: {
            membershipStatus: nextStatus,
            leftAt: null,
            joinedAt: new Date(),
          },
        });
      } else {
        await tx.groupMember.create({
          data: {
            groupId: group.id,
            userId: user.userId,
            memberRole: GroupMemberRole.MEMBER,
            membershipStatus: nextStatus,
          },
        });
      }

      return nextStatus;
    });

    const refreshed = await this.prisma.studyGroup.findUniqueOrThrow({
      where: { id: target.id },
      include: GROUP_SUMMARY_INCLUDE,
    });

    return {
      group: this.toSummaryDto(refreshed, user.userId),
      membershipStatus,
    };
  }

  async getGroupDetail(
    user: AuthenticatedUser,
    groupId: string,
  ): Promise<StudyGroupDetailDto> {
    const group = await this.prisma.studyGroup.findUnique({
      where: { id: groupId },
      include: {
        ...GROUP_SUMMARY_INCLUDE,
        members: {
          orderBy: [{ memberRole: "asc" }, { joinedAt: "asc" }],
          include: {
            user: {
              select: {
                displayName: true,
                avatarUrl: true,
                grade: { select: { name: true } },
              },
            },
          },
        },
        assignments: {
          orderBy: { createdAt: "desc" },
          include: {
            teacher: { select: { displayName: true } },
            submissions: {
              select: { status: true },
            },
          },
        },
      },
    });

    if (!group) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy nhóm/lớp học.",
      });
    }

    const myMembership = group.members.find((m) => m.userId === user.userId);
    const isAdminRead = user.roles.some(
      (r) => r === "SUPER_ADMIN" || r === "SUPPORT_AGENT",
    );
    if (
      !isAdminRead &&
      (!myMembership ||
        myMembership.membershipStatus !== GroupMembershipStatus.ACTIVE)
    ) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message: "Bạn không phải thành viên đang hoạt động của nhóm/lớp học này.",
      });
    }

    const summary = this.toSummaryDto(group, user.userId);
    const isOwner = group.ownerId === user.userId;

    const visibleMembers: GroupMemberItemDto[] = group.members
      .filter((m) =>
        isOwner
          ? m.membershipStatus === GroupMembershipStatus.ACTIVE ||
            m.membershipStatus === GroupMembershipStatus.PENDING
          : m.membershipStatus === GroupMembershipStatus.ACTIVE,
      )
      .map((m) => ({
        id: m.id,
        userId: m.userId,
        displayName: m.user.displayName,
        avatarUrl: m.user.avatarUrl,
        gradeName: m.user.grade?.name ?? null,
        memberRole: m.memberRole,
        membershipStatus: m.membershipStatus,
        groupXp: m.groupXp,
        joinedAt: m.joinedAt.toISOString(),
      }));

    const studentCount = group.members.filter(
      (m) =>
        m.membershipStatus === GroupMembershipStatus.ACTIVE &&
        m.memberRole === GroupMemberRole.MEMBER,
    ).length;

    const targetInfoMap = await this.resolveAssignmentTargets(
      group.assignments.map((a) => ({
        assignmentType: a.assignmentType,
        targetId: a.targetId,
      })),
    );

    return {
      ...summary,
      members: visibleMembers,
      assignments: group.assignments.map((a) => {
        const info = targetInfoMap.get(`${a.assignmentType}:${a.targetId}`);
        const submittedCount = a.submissions.filter(
          (s) => s.status === "SUBMITTED" || s.status === "LATE",
        ).length;
        return {
          id: a.id,
          groupId: a.groupId,
          groupName: group.name,
          teacherId: a.teacherId,
          teacherDisplayName: a.teacher.displayName,
          assignmentType: a.assignmentType,
          targetId: a.targetId,
          targetTitle: info?.title ?? a.title,
          targetHref: info?.href ?? "/quizzes",
          title: a.title,
          instructions: a.instructions,
          maxAttempts: a.maxAttempts,
          shuffleQuestions: a.shuffleQuestions,
          shuffleOptions: a.shuffleOptions,
          dueAt: a.dueAt ? a.dueAt.toISOString() : null,
          showAnswersAfterDue: a.showAnswersAfterDue,
          status: a.status,
          submittedCount,
          totalStudentsCount: studentCount,
          createdAt: a.createdAt.toISOString(),
        };
      }),
    };
  }

  async updateGroupSettings(
    user: AuthenticatedUser,
    groupId: string,
    body: UpdateGroupSettingsRequest,
  ): Promise<StudyGroupSummaryDto> {
    const existing = await this.prisma.studyGroup.findUnique({
      where: { id: groupId },
      select: { id: true, ownerId: true },
    });
    if (!existing) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy nhóm/lớp học.",
      });
    }
    if (existing.ownerId !== user.userId) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message: "Chỉ chủ nhóm/lớp học mới được thay đổi cài đặt.",
      });
    }

    const updated = await this.prisma.studyGroup.update({
      where: { id: groupId },
      data: {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.maxMembers !== undefined
          ? { maxMembers: body.maxMembers }
          : {}),
        ...(body.isChatLocked !== undefined
          ? { isChatLocked: body.isChatLocked }
          : {}),
        ...(body.requireMemberApproval !== undefined
          ? { requireMemberApproval: body.requireMemberApproval }
          : {}),
        ...(body.autoRemindDue !== undefined
          ? { autoRemindDue: body.autoRemindDue }
          : {}),
        ...(body.status !== undefined ? { status: body.status } : {}),
      },
      include: GROUP_SUMMARY_INCLUDE,
    });

    return this.toSummaryDto(updated, user.userId);
  }

  async rotateInviteCode(
    user: AuthenticatedUser,
    groupId: string,
  ): Promise<{ groupId: string; inviteCode: string }> {
    const existing = await this.prisma.studyGroup.findUnique({
      where: { id: groupId },
      select: { id: true, ownerId: true },
    });
    if (!existing) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy nhóm/lớp học.",
      });
    }
    if (existing.ownerId !== user.userId) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message: "Chỉ chủ nhóm/lớp học mới được đổi mã mời.",
      });
    }

    const nextCode = await this.generateUniqueInviteCode();
    await this.prisma.studyGroup.update({
      where: { id: groupId },
      data: { inviteCode: nextCode },
    });

    return { groupId, inviteCode: nextCode };
  }

  async decideMember(
    user: AuthenticatedUser,
    groupId: string,
    memberId: string,
    body: DecideGroupMemberRequest,
  ): Promise<{ memberId: string; membershipStatus: GroupMembershipStatus }> {
    return this.prisma.$transaction(async (tx) => {
      const groupRows = await tx.$queryRaw<
        Array<{ id: string; owner_id: string; max_members: number }>
      >`
        SELECT id, owner_id, max_members FROM study_groups WHERE id = ${groupId}::uuid FOR UPDATE
      `;
      const group = groupRows[0];
      if (!group) {
        throw new NotFoundException({
          code: API_ERROR_CODES.NOT_FOUND,
          message: "Không tìm thấy nhóm/lớp học.",
        });
      }
      if (group.owner_id !== user.userId) {
        throw new ForbiddenException({
          code: API_ERROR_CODES.FORBIDDEN,
          message: "Chỉ chủ nhóm/lớp học mới được duyệt hoặc mời rời thành viên.",
        });
      }

      const member = await tx.groupMember.findFirst({
        where: { id: memberId, groupId },
      });
      if (!member) {
        throw new NotFoundException({
          code: API_ERROR_CODES.NOT_FOUND,
          message: "Không tìm thấy thành viên trong nhóm/lớp học này.",
        });
      }
      if (member.userId === group.owner_id) {
        throw new BadRequestException({
          code: API_ERROR_CODES.VALIDATION_FAILED,
          message: "Không thể tự từ chối hoặc loại chủ nhóm/lớp học.",
        });
      }

      if (body.decision === "APPROVE") {
        const activeCount = await tx.groupMember.count({
          where: {
            groupId,
            membershipStatus: GroupMembershipStatus.ACTIVE,
          },
        });
        if (
          member.membershipStatus !== GroupMembershipStatus.ACTIVE &&
          activeCount >= group.max_members
        ) {
          throw new ConflictException({
            code: API_ERROR_CODES.CONFLICT,
            message: `Lớp học đã đạt sĩ số tối đa (${group.max_members} thành viên).`,
          });
        }
        await tx.groupMember.update({
          where: { id: member.id },
          data: {
            membershipStatus: GroupMembershipStatus.ACTIVE,
            leftAt: null,
          },
        });
        return {
          memberId: member.id,
          membershipStatus: GroupMembershipStatus.ACTIVE,
        };
      }

      const nextStatus =
        body.decision === "REJECT"
          ? GroupMembershipStatus.REJECTED
          : GroupMembershipStatus.LEFT;

      await tx.groupMember.update({
        where: { id: member.id },
        data: {
          membershipStatus: nextStatus,
          leftAt: new Date(),
        },
      });
      return { memberId: member.id, membershipStatus: nextStatus };
    });
  }

  async leaveGroup(
    user: AuthenticatedUser,
    groupId: string,
  ): Promise<{ left: true; groupId: string }> {
    const group = await this.prisma.studyGroup.findUnique({
      where: { id: groupId },
      select: { id: true, ownerId: true },
    });
    if (!group) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy nhóm/lớp học.",
      });
    }
    if (group.ownerId === user.userId) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message:
          "Chủ nhóm/lớp học không thể rời nhóm. Hãy lưu trữ nhóm trong phần cài đặt nếu không còn dùng.",
      });
    }

    await this.prisma.groupMember.updateMany({
      where: { groupId, userId: user.userId },
      data: {
        membershipStatus: GroupMembershipStatus.LEFT,
        leftAt: new Date(),
      },
    });
    return { left: true, groupId };
  }

  /**
   * Kiểm tra 2 người dùng có cùng là thành viên ACTIVE của ít nhất 1 nhóm/lớp học không
   * (dùng cho phân quyền Quiz chế độ GROUP_ONLY — lc-quiz-teacher).
   */
  async sharesActiveGroupWith(
    userIdA: string,
    userIdB: string,
  ): Promise<boolean> {
    if (userIdA === userIdB) return true;
    const rows = await this.prisma.$queryRaw<Array<{ exists: boolean }>>`
      SELECT EXISTS (
        SELECT 1
        FROM group_members m1
        INNER JOIN group_members m2 ON m1.group_id = m2.group_id
        INNER JOIN study_groups g ON g.id = m1.group_id
        WHERE m1.user_id = ${userIdA}::uuid
          AND m2.user_id = ${userIdB}::uuid
          AND m1.membership_status = 'ACTIVE'
          AND m2.membership_status = 'ACTIVE'
          AND g.status = 'ACTIVE'
      ) AS "exists"
    `;
    return Boolean(rows[0]?.exists);
  }

  async resolveAssignmentTargets(
    items: Array<{
      assignmentType: "QUIZ" | "LESSON" | "GAME_LEVEL" | "EXPERIMENT";
      targetId: string;
    }>,
  ): Promise<Map<string, { title: string; href: string }>> {
    const map = new Map<string, { title: string; href: string }>();
    const quizIds = items
      .filter((i) => i.assignmentType === "QUIZ")
      .map((i) => i.targetId);
    const lessonIds = items
      .filter((i) => i.assignmentType === "LESSON")
      .map((i) => i.targetId);
    const gameIds = items
      .filter((i) => i.assignmentType === "GAME_LEVEL")
      .map((i) => i.targetId);
    const expIds = items
      .filter((i) => i.assignmentType === "EXPERIMENT")
      .map((i) => i.targetId);

    const [quizzes, lessons, games, experiments] = await Promise.all([
      quizIds.length > 0
        ? this.prisma.quiz.findMany({
            where: { id: { in: quizIds } },
            select: { id: true, title: true },
          })
        : Promise.resolve([]),
      lessonIds.length > 0
        ? this.prisma.lesson.findMany({
            where: { id: { in: lessonIds } },
            select: { id: true, slug: true, title: true },
          })
        : Promise.resolve([]),
      gameIds.length > 0
        ? this.prisma.gameLevel.findMany({
            where: { id: { in: gameIds } },
            select: { id: true, title: true },
          })
        : Promise.resolve([]),
      expIds.length > 0
        ? this.prisma.experiment.findMany({
            where: { id: { in: expIds } },
            select: { id: true, slug: true, title: true },
          })
        : Promise.resolve([]),
    ]);

    for (const q of quizzes) {
      map.set(`QUIZ:${q.id}`, { title: q.title, href: `/quizzes/${q.id}/play` });
    }
    for (const l of lessons) {
      map.set(`LESSON:${l.id}`, {
        title: l.title,
        href: `/lessons/${l.slug}/read`,
      });
    }
    for (const g of games) {
      map.set(`GAME_LEVEL:${g.id}`, {
        title: g.title,
        href: `/games/${g.id}/play`,
      });
    }
    for (const e of experiments) {
      map.set(`EXPERIMENT:${e.id}`, {
        title: e.title,
        href: `/experiments/${e.slug}`,
      });
    }
    return map;
  }

  async generateUniqueInviteCode(): Promise<string> {
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = generateSecureInviteCode(10);
      const exists = await this.prisma.studyGroup.findUnique({
        where: { inviteCode: code },
        select: { id: true },
      });
      if (!exists) return code;
    }
    return generateSecureInviteCode(14);
  }

  async assertGradeAndOptionalTopic(
    gradeId: string,
    focusTopicId: string | null,
  ): Promise<void> {
    const grade = await this.prisma.grade.findUnique({
      where: { id: gradeId },
      select: { id: true },
    });
    if (!grade) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Khối lớp không tồn tại.",
      });
    }
    if (focusTopicId) {
      const topic = await this.prisma.topic.findUnique({
        where: { id: focusTopicId },
        select: { id: true, gradeId: true },
      });
      if (!topic || topic.gradeId !== gradeId) {
        throw new BadRequestException({
          code: API_ERROR_CODES.VALIDATION_FAILED,
          message: "Chuyên đề trọng tâm không thuộc khối lớp đã chọn.",
        });
      }
    }
  }
}
