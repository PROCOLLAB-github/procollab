/** @format */
import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { APP_ROUTES } from "../../../app.routes";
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

@Component({ template: "Страница не найдена" })
class NotFoundPage {}

describe("Старые адреса отдельных заявок", () => {
  it.each([
    "solutions/new",
    "solutions/42",
    "solutions/42/edit",
    "solutions/42/evaluation",
    "solutions-rating",
    "published-solutions",
    "published-solutions/42",
  ])("возвращает 404 для %s", async path => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          ...APP_ROUTES.filter(route => route.path?.startsWith("office/program/")),
          { path: "office/program/:programId", children: PROGRAM_DETAIL_ROUTES },
          { path: "**", component: NotFoundPage },
        ]),
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl("/office/program/7/" + path, NotFoundPage);
    expect(harness.routeNativeElement?.textContent).toContain("Страница не найдена");
  });
});
