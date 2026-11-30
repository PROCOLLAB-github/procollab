/** @format */

import { PROGRAM_DETAIL_ROUTES } from "./detail.routes";

describe("PROGRAM_DETAIL_ROUTES", () => {
  it("регистрирует analytics как вложенную вкладку detail программы", () => {
    const detailRoute = PROGRAM_DETAIL_ROUTES.find(route => route.path === "");
    const analyticsRoute = detailRoute?.children?.find(route => route.path === "analytics");

    expect(analyticsRoute?.component).toBeDefined();
  });

  it("регистрирует список участников отдельно от публичной вкладки members", () => {
    const detailRoute = PROGRAM_DETAIL_ROUTES.find(route => route.path === "");
    const participantsRoute = detailRoute?.children?.find(
      route => route.path === "analytics/participants",
    );

    expect(participantsRoute?.loadComponent).toBeDefined();
    expect(detailRoute?.children?.find(route => route.path === "members")?.component).toBeDefined();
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
