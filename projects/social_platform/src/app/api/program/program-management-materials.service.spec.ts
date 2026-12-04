/** @format */

import { HTTP_INTERCEPTORS, provideHttpClient, withInterceptorsFromDi } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { API_URL, CamelcaseInterceptor, LoggerService } from "@corelib";
import { Program } from "@domain/program/program.model";
import { ProgramHttpAdapter } from "@infrastructure/adapters/program/program-http.adapter";
import { ProgramRepository } from "@infrastructure/repository/program/program.repository";
import { firstValueFrom, of } from "rxjs";
import { ProgramShellInfoService } from "./facades/program-shell-info.service";
import { ProgramManagementMaterialsService } from "./program-management-materials.service";

describe("Program management materials API", () => {
  it("uses the management paths and revision formats, and invalidates public caches after successful writes", async () => {
    const invalidatePrograms = vi.fn();
    const previous = { id: 42, materials: [] } as unknown as Program;
    const fresh = { ...previous, materials: [{ title: "Файл", url: "https://example.test/file" }] };
    const getOne = vi.fn().mockReturnValueOnce(of(previous)).mockReturnValue(of(fresh));
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting(),
        { provide: HTTP_INTERCEPTORS, useClass: CamelcaseInterceptor, multi: true },
        { provide: LoggerService, useValue: { warn: vi.fn() } },
        { provide: API_URL, useValue: "/api" },
        { provide: ProgramShellInfoService, useValue: { invalidatePrograms } },
        { provide: ProgramHttpAdapter, useValue: { getOne } },
      ],
    });
    const api = TestBed.inject(ProgramManagementMaterialsService);
    const http = TestBed.inject(HttpTestingController);
    const detail = TestBed.inject(ProgramRepository);
    expect(await firstValueFrom(detail.getOne(42))).toBe(previous);

    const listUrl = "/api/programs/42/management/materials/";
    const body = { title: "Файл", url: null, file: "https://example.test/file" };
    const raw = {
      ...body,
      id: 17,
      updated_at: "2030-10-19T13:00:00+03:00",
      file: { id: body.file, link: body.file, name: "file", extension: "", size: 21 },
    };

    const list = firstValueFrom(api.list(42));
    http.expectOne({ method: "GET", url: listUrl }).flush([raw]);
    const [material] = await list;
    expect(material).toEqual({ ...body, id: 17, file: raw.file, updatedAt: raw.updated_at });
    expect(invalidatePrograms).not.toHaveBeenCalled();

    const creation = firstValueFrom(api.create(42, body));
    const post = http.expectOne({ method: "POST", url: listUrl });
    expect(post.request.body).toEqual(body);
    post.flush(raw, { status: 201, statusText: "Created" });
    expect(await creation).toEqual(material);
    expect(invalidatePrograms).toHaveBeenCalledTimes(1);
    expect(await firstValueFrom(detail.getOne(42))).toBe(fresh);
    expect(getOne).toHaveBeenCalledTimes(2);

    const itemUrl = listUrl + "17/";
    const conflict = firstValueFrom(api.update(42, material, body));
    const stale = http.expectOne({ method: "PATCH", url: itemUrl });
    expect(stale.request.body).toEqual({ ...body, expected_updated_at: raw.updated_at });
    stale.flush(
      { code: "stale_material", detail: "Материал уже изменён." },
      { status: 409, statusText: "Conflict" },
    );
    await expect(conflict).rejects.toMatchObject({
      status: 409,
      error: { code: "stale_material" },
    });
    expect(invalidatePrograms).toHaveBeenCalledTimes(1);

    const update = firstValueFrom(api.update(42, material, body));
    http.expectOne({ method: "PATCH", url: itemUrl }).flush(raw);
    expect(await update).toEqual(material);
    expect(invalidatePrograms).toHaveBeenCalledTimes(2);

    const deletion = firstValueFrom(api.delete(42, material));
    const request = http.expectOne(req => req.method === "DELETE" && req.url === itemUrl);
    expect(request.request.params.get("expected_updated_at")).toBe(raw.updated_at);
    request.flush(null, { status: 204, statusText: "No Content" });
    await deletion;
    expect(invalidatePrograms).toHaveBeenCalledTimes(3);
    http.verify();
  });
});
