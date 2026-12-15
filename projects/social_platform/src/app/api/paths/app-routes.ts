/** @format */

/**
 * Типизированные билдеры абсолютных путей приложения.
 * Используй вместо хардкод-строк в `router.navigate*`, resolver-ах и фасадах.
 * Шаблоны (`routerLink` в HTML) пока оставлены как есть — они мигрируются отдельно.
 */
export const AppRoutes = {
  office: {
    root: () => "/office",
    feed: () => "/office/feed",
    evaluation: () => "/office/evaluation",
    projectEvaluation: (programId: number | string, projectId: number | string) =>
      `/office/evaluation/${programId}/projects/${projectId}`,
    chats: () => "/office/chats",
    members: () => "/office/members",
    vacancies: () => "/office/vacancies/all",
    vacanciesMy: () => "/office/vacancies/my",
    vacancy: (vacancyId: number | string) => `/office/vacancies/${vacancyId}`,
  },

  auth: {
    login: () => "/auth/login",
    register: () => "/auth/register",
    verifyEmail: () => "/auth/verification/email",
    resetPasswordConfirm: () => "/auth/reset_password/confirm",
    resetPasswordEmail: () => "/auth/reset_password/send_email",
  },

  courses: {
    list: () => "/office/courses/all",
    detail: (courseId: number | string) => `/office/courses/${courseId}`,
  },

  projects: {
    all: () => "/office/projects/all",
    my: () => "/office/projects/my",
    subscriptions: () => "/office/projects/subscriptions",
    detail: (projectId: number | string) => `/office/projects/${projectId}`,
    edit: (projectId: number | string) => `/office/projects/${projectId}/edit`,
    chat: (projectId: number | string) => `/office/projects/${projectId}/chat`,
    workSection: (projectId: number | string) => `/office/projects/${projectId}/work-section`,
    team: (projectId: number | string) => `/office/projects/${projectId}/team`,
    vacancies: (projectId: number | string) => `/office/projects/${projectId}/vacancies`,
  },

  program: {
    organizerInvitation: (token: string) => `/organizer-invitation/${encodeURIComponent(token)}`,
    root: () => "/office/program",
    list: () => "/office/program/all",
    create: () => "/office/program/create",
    managed: () => "/office/program/managed",
    launch: (id: number | string) => `/office/program/${id}/launch`,
    preview: (id: number | string) => `/office/program/${id}/preview`,
    management: (id: number | string, section = "settings") =>
      `/office/program/${id}/management/${section}`,
    detail: (programId: number | string) => `/office/program/${programId}`,
    projects: (programId: number | string) => `/office/program/${programId}/projects`,
    projectsRating: (programId: number | string) => `/office/program/${programId}/projects-rating`,
    projectAssessment: (programId: number | string, projectId: number | string) =>
      `/office/program/${programId}/projects-rating/${projectId}`,
    evaluationManagement: (programId: number | string) =>
      `/office/program/${programId}/management/settings`,
    publishedSolutions: (programId: number | string) =>
      `/office/program/${programId}/published-solutions`,
    publishedSolution: (programId: number | string, solutionId: number | string) =>
      `/office/program/${programId}/published-solutions/${solutionId}`,
    solutionCreate: (programId: number | string) => `/office/program/${programId}/solutions/new`,
    solution: (programId: number | string, solutionId: number | string) =>
      `/office/program/${programId}/solutions/${solutionId}`,
    solutionEdit: (programId: number | string, solutionId: number | string) =>
      `/office/program/${programId}/solutions/${solutionId}/edit`,
    analytics: (programId: number | string) => `/office/program/${programId}/management/analytics`,
    analyticsParticipants: (programId: number | string) =>
      `/office/program/${programId}/management/participants`,
    analyticsProjects: (programId: number | string) =>
      `/office/program/${programId}/management/projects`,
    analyticsCertificates: (programId: number | string) =>
      `/office/program/${programId}/management/certificates`,
    members: (programId: number | string) => `/office/program/${programId}/members`,
    register: (programId: number | string) => `/office/program/${programId}/register`,
  },

  chats: {
    detail: (chatId: number | string) => `/office/chats/${chatId}`,
  },

  profile: {
    detail: (userId: number | string) => `/office/profile/${userId}`,
    edit: () => `/office/profile/edit`,
  },

  members: {
    root: () => "/office/members",
  },

  onboarding: {
    root: () => "/office/onboarding",
    stage: (n: number) => `/office/onboarding/stage-${n}`,
  },
} as const;
