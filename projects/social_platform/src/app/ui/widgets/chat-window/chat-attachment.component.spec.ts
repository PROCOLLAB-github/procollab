/** @format */

import { HttpClientTestingModule, HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { API_URL } from "@corelib";
import { ChatFile } from "@domain/chat/chat-message.model";
import { ChatAttachmentComponent } from "./chat-attachment.component";

describe("ChatAttachmentComponent", () => {
  it("downloads only an attachment belonging to the current chat and message", async () => {
    await TestBed.configureTestingModule({
      imports: [ChatAttachmentComponent, HttpClientTestingModule],
      providers: [{ provide: API_URL, useValue: "" }],
    }).compileComponents();
    const fixture = TestBed.createComponent(ChatAttachmentComponent);
    const http = TestBed.inject(HttpTestingController);
    const container = fixture.nativeElement as HTMLElement;
    fixture.componentRef.setInput("chatType", "projects");
    fixture.componentRef.setInput("chatId", 3);
    fixture.componentRef.setInput("messageId", 7);

    for (const link of [
      "https://example.test/raw.pdf",
      "/chats/projects/30/messages/7/files/file-id/download/",
      "/chats/projects/3/messages/70/files/file-id/download/",
    ]) {
      fixture.componentRef.setInput("file", {
        name: "Файл",
        extension: "pdf",
        size: 5,
        link,
      } as ChatFile);
      fixture.detectChanges();
      expect(container.querySelector("button, a")).toBeNull();
      expect(container.textContent).toContain("файл недоступен");
    }

    const link = "/chats/projects/3/messages/7/files/file-id/download/";
    fixture.componentRef.setInput("file", {
      name: "Файл",
      extension: "pdf",
      size: 5,
      link,
    } as ChatFile);
    fixture.detectChanges();
    container.querySelector("button")!.click();
    const request = http.expectOne(link);
    expect(request.request.method).toBe("GET");
    expect(request.request.responseType).toBe("blob");
    fixture.destroy();
    http.verify();
  });
});
