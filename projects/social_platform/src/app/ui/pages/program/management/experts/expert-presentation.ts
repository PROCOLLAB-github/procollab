/** @format */
import { ExpertRow } from "@domain/program/evaluation-workspace.model";
import { AppRoutes } from "@api/paths/app-routes";
import { RowAction } from "../solution-applications/solution-row-actions.component";

export type ExpertDialogIssue = {
  message: string;
  kind?: "refresh" | "case-selection";
};

export function expertAssignmentsAction(programId: number, expert: ExpertRow): RowAction {
  return {
    id: "view-assignments",
    label: "Посмотреть назначения",
    routerLink: AppRoutes.program.management(programId, "projects"),
    queryParams: { tab: "allocation", expert: expert.id },
  };
}

export function expertDialogBodyClass(kind: string | null): string {
  const variant =
    kind === "invite" || kind === "method" || kind === "revoke"
      ? "compact"
      : kind === "scope"
        ? "scope"
        : kind === "project" ||
            kind === "assignments" ||
            kind === "auto" ||
            kind === "assign" ||
            kind === "assign-many"
          ? "assignments"
          : "wide";
  return `modal__body--no-flex experts-modal experts-modal--${variant}`;
}

export function expertStatusLabel(row: ExpertRow): string {
  if (row.status === "joined")
    return row.isOrganizer ? "Доступ организатора" : "Доступ предоставлен";
  if (row.status === "expired") return "Приглашение истекло";
  if (row.status === "revoked") return "Приглашение отозвано";
  return "Ожидает принятия";
}
export function expertStatusDescription(row: ExpertRow, assignmentLabel = "Проекты"): string {
  if (row.status === "joined" && row.isOrganizer) {
    return `Организатору доступно оценивание. ${assignmentLabel} можно назначить ему вручную.`;
  }
  return row.status === "joined"
    ? `Эксперт добавлен в программу. ${assignmentLabel} для оценки назначаются отдельно.`
    : row.status === "pending"
      ? "Эксперт еще не принял приглашение. Статус отправки письма указан ниже."
      : row.status === "expired"
        ? "Срок приглашения истек. Его можно отправить повторно через меню действий."
        : "Приглашение отозвано организатором.";
}
export function expertDeliveryLabel(row: ExpertRow): string {
  if (row.status !== "pending") return "";
  if (row.deliveryStatus === "failed") return "Не удалось отправить письмо";
  if (row.deliveryStatus === "queued") return "Письмо в очереди";
  if (row.deliveryStatus === "sent") return "Письмо отправлено · ждем принятия";
  return "Статус отправки неизвестен";
}
export function expertInitials(row: Pick<ExpertRow, "name" | "email">): string {
  return (row.name || row.email)
    .split(/\s+/)
    .slice(0, 2)
    .map(part => part[0])
    .join("")
    .toUpperCase();
}
export function expertScopeLabel(row: ExpertRow): string {
  return (row.allCases ?? true)
    ? "Все кейсы"
    : row.caseNames?.length
      ? row.caseNames.map(name => name ?? "Без выбранного кейса").join(", ")
      : "Кейсы не выбраны";
}
