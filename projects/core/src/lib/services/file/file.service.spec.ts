/** @format */

import { TestBed } from "@angular/core/testing";

import { HttpClientTestingModule, HttpTestingController } from "@angular/common/http/testing";
import { FileService } from "./file.service";
import { API_URL } from "../../providers";

describe("FileService", () => {
  let service: FileService;

  beforeEach(() => {
    // FileService → ApiService → токен API_URL. AuthService больше не используется.
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [{ provide: API_URL, useValue: "https://api.test" }],
    });
    service = TestBed.inject(FileService);
  });

  it("should be created", () => {
    expect(service).toBeTruthy();
  });

  it("selects private storage for direct chat originals", () => {
    const file = new File(["image"], "photo.png", { type: "image/png" });
    service.uploadFile(file, true, "direct_chat").subscribe();
    const http = TestBed.inject(HttpTestingController);
    const request = http.expectOne(
      "https://api.test/files/?preserve_original=true&scope=direct_chat",
    );
    expect(request.request.method).toBe("POST");
    expect((request.request.body as FormData).get("file")).toBe(file);
    request.flush({ url: "https://storage.test/photo.png" });
    http.verify();
  });

  it("downloads protected direct and project attachments from the API as blobs", () => {
    const http = TestBed.inject(HttpTestingController);
    const links = [
      "/chats/directs/1_2/messages/12/files/abc/download/",
      "/chats/projects/5/messages/13/files/abc/download/",
    ];

    for (const link of links) {
      let downloaded: Blob | undefined;
      service.downloadChatAttachment(link).subscribe(blob => (downloaded = blob));
      const request = http.expectOne("https://api.test" + link);
      expect(request.request.responseType).toBe("blob");
      const original = new Blob(["image"], { type: "application/octet-stream" });
      request.flush(original);
      expect(downloaded).toBe(original);
    }

    for (const url of ["https://storage.test" + links[0], "//storage.test" + links[0]]) {
      expect(service.isChatAttachmentLink(url)).toBe(false);
      expect(() => service.downloadChatAttachment(url)).toThrow();
    }
    http.verify();
  });
});
