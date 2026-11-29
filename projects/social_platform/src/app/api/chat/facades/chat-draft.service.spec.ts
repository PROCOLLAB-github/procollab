/** @format */

import { HttpClientTestingModule, HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { API_URL } from "@corelib";
import { TokenService } from "@core/lib/services/tokens/token.service";
import { ChatDraftService } from "./chat-draft.service";

describe("ChatDraftService", () => {
  let service: ChatDraftService;
  let http: HttpTestingController;
  let activeUser: number;
  const path = "/chats/projects/42/draft/";

  beforeEach(() => {
    activeUser = 9;
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        { provide: API_URL, useValue: "" },
        {
          provide: TokenService,
          useValue: {
            getTokens: () => ({
              access: "header." + btoa(JSON.stringify({ user_id: activeUser })) + ".signature",
            }),
          },
        },
      ],
    });
    service = TestBed.inject(ChatDraftService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it("keeps local typing during a read and writes only after explicit conflict resolution", () => {
    const session = service.open("projects", 42, 9);
    const read = http.expectOne(path);
    session.update("Локальный текст");
    read.flush({ text: "Черновик с другого устройства", revision: 3 });

    expect(session.state()).toEqual({ text: "Локальный текст", status: "conflict" });
    session.flush();
    http.expectNone(path);

    session.keepLocal();
    const write = http.expectOne({ method: "PUT", url: path });
    expect(write.request.body).toEqual({ text: "Локальный текст", revision: 3 });
    write.flush({ text: "Локальный текст", revision: 4 });
    expect(service.hasDraft("projects", 42, 9)).toBe(true);
  });

  it("keeps a newer local edit after a sent message is confirmed", () => {
    const session = service.open("projects", 42, 9);
    http.expectOne(path).flush({ text: "Первое", revision: 2 });
    const firstAck = session.clearAfterSend();

    session.update("Новое", true);
    firstAck();
    session.flush();
    const write = http.expectOne({ method: "PUT", url: path });
    expect(write.request.body).toEqual({ text: "Новое", revision: 2 });
    write.flush({ text: "Новое", revision: 3 });
    expect(session.text()).toBe("Новое");

    session.clearAfterSend()();
    const clear = http.expectOne({ method: "PUT", url: path });
    expect(clear.request.body).toEqual({ text: "", revision: 3 });
    clear.flush({ text: "", revision: 4 });
    expect(service.hasDraft("projects", 42, 9)).toBe(false);
  });

  it("does not write a previous account's draft after the authenticated user changes", () => {
    const previous = service.open("projects", 42, 9);
    http.expectOne(path).flush({ text: "", revision: 0 });
    previous.update("Приватный черновик");
    activeUser = 17;
    previous.flush();
    http.expectNone(path);

    const current = service.open("projects", 42, activeUser);
    http.expectOne(path).flush({ text: "Черновик текущего пользователя", revision: 2 });
    expect(current.text()).toBe("Черновик текущего пользователя");
    expect(previous.text()).toBe("Приватный черновик");
  });
});
