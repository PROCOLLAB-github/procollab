/** @format */

import { PROGRAM_DETAIL_ROUTES } from "./detail.routes";
import { PROGRAM_ROUTES } from "./program.routes";

describe("PROGRAM_DETAIL_ROUTES", () => {
  it("регистрирует analytics как вложенную вкладку detail программы", () => {
    const detailRoute = PROGRAM_DETAIL_ROUTES.find(route => route.path === "");
    const analyticsRoute = detailRoute?.children?.find(route => route.path === "analytics");

    expect(analyticsRoute?.component).toBeDefined();
  });

  it("открывает список участников вне публичной обложки и сохраняет старую закладку", () => {
    const routes = PROGRAM_ROUTES[0].children!;
    expect(
      routes.find(route => route.path === ":programId/management/participants")?.loadComponent,
    ).toBeDefined();
    expect(
      routes.find(route => route.path === ":programId/analytics/participants")?.redirectTo,
    ).toBe(":programId/management/participants");
    const detailRoute = PROGRAM_DETAIL_ROUTES.find(route => route.path === "");
    expect(detailRoute?.children?.find(route => route.path === "members")?.component).toBeDefined();
  });

  it("регистрирует список проектов организатора отдельно от вкладки projects", () => {
    const children = PROGRAM_DETAIL_ROUTES.find(route => route.path === "")?.children;

    expect(
      children?.find(route => route.path === "analytics/projects")?.loadComponent,
    ).toBeDefined();
    expect(children?.find(route => route.path === "projects")?.component).toBeDefined();
  });

  it("регистрирует сертификаты в аналитике с проверкой выхода", () => {
    const certificatesRoute = PROGRAM_DETAIL_ROUTES.find(
      route => route.path === "",
    )?.children?.find(route => route.path === "analytics/certificates");
    expect(certificatesRoute?.loadComponent).toBeDefined();
    expect(certificatesRoute?.canDeactivate).toHaveLength(1);
  });

  it("перенаправляет legacy register URL на detail программы", () => {
    const registerRoute = PROGRAM_DETAIL_ROUTES.find(route => route.path === "register");

    expect(registerRoute).toMatchObject({
      path: "register",
      pathMatch: "full",
      redirectTo: "",
    });
    expect(registerRoute?.component).toBeUndefined();
    expect(registerRoute?.resolve).toBeUndefined();
  });
});
