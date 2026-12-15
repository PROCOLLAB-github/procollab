/** @format */
import { PROGRAM_DETAIL_ROUTES } from "./detail.routes";
import { PROGRAM_ROUTES } from "./program.routes";

describe("Маршруты организатора программы", () => {
  const routes = PROGRAM_ROUTES[0].children!;
  const publicChildren = PROGRAM_DETAIL_ROUTES.find(route => route.path === "")?.children;

  it.each(["analytics", "participants", "projects", "certificates"])(
    "открывает %s отдельно от публичной карточки и сохраняет старую ссылку",
    section => {
      expect(
        routes.find(route => route.path === ":programId/management/" + section)?.loadComponent,
      ).toBeDefined();
      const old =
        section === "analytics" ? ":programId/analytics" : ":programId/analytics/" + section;
      expect(routes.find(route => route.path === old)?.redirectTo).toBeDefined();
      expect(publicChildren?.some(route => route.path?.startsWith("analytics"))).toBe(false);
    },
  );

  it("различает режимы оценивания и сохраняет их проверки при выходе", () => {
    for (const [section, path] of [
      ["criteria", "settings"],
      ["experts", "experts"],
      ["allocation", "projects"],
      ["results", "results"],
    ]) {
      const match = routes.find(route => route.data?.["evaluationSection"] === section);
      expect(match?.path).toBe(":programId/management/" + path);
      expect(match?.canDeactivate).toHaveLength(1);
      expect(!!match?.canMatch).toBe(section === "criteria" || section === "allocation");
    }
    expect(
      routes.find(route => route.path === ":programId/analytics/evaluation")?.redirectTo,
    ).toBeTypeOf("function");
    expect(
      routes.find(route => route.path === ":programId/management/certificates")?.canDeactivate,
    ).toHaveLength(1);
  });

  it("сохраняет публичные списки и старый публичный маршрут регистрации", () => {
    expect(publicChildren?.find(route => route.path === "members")?.component).toBeDefined();
    expect(publicChildren?.find(route => route.path === "projects")?.loadComponent).toBeDefined();
    expect(PROGRAM_DETAIL_ROUTES.find(route => route.path === "register")).toMatchObject({
      path: "register",
      pathMatch: "full",
      redirectTo: "",
    });
  });
});
