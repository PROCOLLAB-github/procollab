/** @format */

import { HttpParams } from "@angular/common/http";
import { TestBed } from "@angular/core/testing";
import { WebsocketService } from "@core/lib/services/websockets/websocket.service";
import { ApiService } from "@core/public-api";
import { EMPTY, firstValueFrom, of } from "rxjs";
import { ProgramChannelService } from "./program-channel.service";

describe("ProgramChannelService", () => {
  let service: ProgramChannelService;
  const get = vi.fn();

  beforeEach(() => {
    get.mockReset();
    TestBed.configureTestingModule({
      providers: [
        { provide: ApiService, useValue: { get } },
        { provide: WebsocketService, useValue: { on: () => EMPTY } },
      ],
    });
    service = TestBed.inject(ProgramChannelService);
  });

  it("loads every authorized channel page through the app API", async () => {
    get
      .mockReturnValueOnce(of({ results: [{ id: 19 }], next: "next-page" }))
      .mockReturnValueOnce(of({ results: [{ id: 20 }], next: null }));
    await expect(firstValueFrom(service.list())).resolves.toEqual([{ id: 19 }, { id: 20 }]);
    expect(
      get.mock.calls.map(([path, params]) => [path, (params as HttpParams).get("offset")]),
    ).toEqual([
      ["/chats/channels/", "0"],
      ["/chats/channels/", "50"],
    ]);
  });

  it("normalizes the unpaginated protected file list from Django", async () => {
    const files = [
      { name: "Расписание", link: "/chats/channels/10/messages/1/files/key/download/" },
    ];
    get.mockReturnValueOnce(of(files));
    await expect(firstValueFrom(service.files(10, 0))).resolves.toEqual({
      results: files,
      next: null,
    });
    expect(get.mock.calls[0][0]).toBe("/chats/channels/10/files/");
  });

  it("uses scope and author filters on the channel history endpoint", async () => {
    get.mockReturnValueOnce(of({ results: [], next: null }));
    await firstValueFrom(
      service.search(10, { query: "встреча", scope: "files", authorId: "8" }, 20),
    );
    const [path, params] = get.mock.calls[0];
    expect(path).toBe("/chats/channels/10/messages/");
    expect((params as HttpParams).get("q")).toBe("встреча");
    expect((params as HttpParams).get("scope")).toBe("files");
    expect((params as HttpParams).get("author_id")).toBe("8");
    expect((params as HttpParams).get("offset")).toBe("20");
  });
});
