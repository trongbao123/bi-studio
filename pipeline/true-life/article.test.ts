import { describe, expect, it, vi } from "vitest";
import { readArticle, readSources, SourceShortageError } from "./article-fetch";
import { articleParagraphs } from "./article-text";

const sentence = (tag: string, index: number) => `Đoạn ${index} của ${tag} kể lại lời người trong cuộc về những năm tháng khó khăn nhất đời mình.`;
const page = (tag: string) => `<html><head><script>var x = "<p>mã</p>";</script></head><body>
<nav><p>Trang chủ Thời sự Đời sống và nhiều chuyên mục khác của toà soạn</p></nav>
<article>${Array.from({ length: 20 }, (_, index) => `<p>${sentence(tag, index + 1)}</p>`).join("")}</article>
<aside><p>Quảng cáo: mua ngay hôm nay để nhận ưu đãi lớn nhất trong năm</p></aside>
<div class="related-news"><p>Bài liên quan: một câu chuyện khác hẳn không dính gì tới bài này</p></div>
<footer><p>Bản quyền thuộc về toà soạn, cấm sao chép dưới mọi hình thức</p></footer></body></html>`;

const ok = (body: string) => new Response(body, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });

function network(answer: (url: string) => Response, address = "93.184.216.34") {
  return {
    fetchImpl: vi.fn(async (input: string | URL | Request) => answer(String(input))),
    resolveHost: vi.fn(async () => [address]),
  };
}

describe("rút chữ bài báo", () => {
  it("AC-2: chỉ lấy đoạn văn của bài, bỏ menu, quảng cáo, bài liên quan", () => {
    const paragraphs = articleParagraphs(page("bài một"));

    expect(paragraphs).toHaveLength(20);
    expect(paragraphs[0]).toBe(sentence("bài một", 1));
    expect(paragraphs.join(" ")).not.toMatch(/Trang chủ|Quảng cáo|Bài liên quan|Bản quyền/);
  });

  it("AC-2: trang bọc cả bài trong form vẫn đọc được chữ", () => {
    const wrapped = page("bài hai").replace("<article>", '<form id="aspnetForm"><article>').replace("</article>", "</article></form>");

    expect(articleParagraphs(wrapped)).toHaveLength(20);
  });

  it("AC-2: class chỉ chứa chữ comment như documentary thì không bị coi là khối bình luận", () => {
    const kept = page("bài ba").replace("<article>", '<div class="documentary commentary-body">').replace("</article>", "</div>");

    const paragraphs = articleParagraphs(kept);

    expect(paragraphs).toHaveLength(20);
    expect(paragraphs.join(" ")).not.toMatch(/Bài liên quan/);
  });
});

describe("tải bài báo", () => {
  it.each([
    "http://bao-mot.vn/a",
    "https://user:mk@bao-mot.vn/a",
    "https://localhost/a",
    "https://127.0.0.1/a",
    "https://10.0.0.5/a",
    "https://169.254.169.254/latest",
    "https://[::1]/a",
    "https://may.internal/a",
  ])("AC-2: không gọi tới địa chỉ cấm %s", async (url) => {
    const net = network(() => ok(page("x")));

    await expect(readArticle({ url, network: net })).rejects.toThrow();
    expect(net.fetchImpl).not.toHaveBeenCalled();
  });

  it("AC-2: chặn tên miền trỏ về mạng nội bộ", async () => {
    const net = network(() => ok(page("x")), "192.168.1.10");

    await expect(readArticle({ url: "https://bao-mot.vn/a", network: net })).rejects.toThrow();
    expect(net.fetchImpl).not.toHaveBeenCalled();
  });

  it("AC-2: kiểm lại địa chỉ sau chuyển hướng và dừng vòng chuyển hướng", async () => {
    const toPrivate = network(() => new Response(null, { status: 302, headers: { location: "https://127.0.0.1/x" } }));
    const looping = network(() => new Response(null, { status: 302, headers: { location: "https://bao-mot.vn/a" } }));

    await expect(readArticle({ url: "https://bao-mot.vn/a", network: toPrivate })).rejects.toThrow();
    await expect(readArticle({ url: "https://bao-mot.vn/a", network: looping })).rejects.toThrow();
    expect(toPrivate.fetchImpl).toHaveBeenCalledTimes(1);
    expect(looping.fetchImpl.mock.calls.length).toBeLessThanOrEqual(6);
  });

  it("AC-2: bỏ trang quá lớn", async () => {
    const net = network(() => ok("a".repeat(6_000_000)));

    await expect(readArticle({ url: "https://bao-mot.vn/a", network: net })).rejects.toThrow();
  });

  it("AC-2: trang không phải UTF-8 thì coi là không đọc được", async () => {
    const latin = Uint8Array.from([0x3c, 0x70, 0x3e, 0xe9, 0x20, 0xf4, 0x3c, 0x2f, 0x70, 0x3e]);
    const net = network(() => new Response(latin, { status: 200 }));

    await expect(readArticle({ url: "https://bao-mot.vn/a", network: net })).rejects.toThrow();
  });
});

describe("đủ nguồn mới viết", () => {
  const urls = ["https://bao-mot.vn/a", "https://bao-mot.vn/b", "https://bao-hai.com.vn/c", "https://bao-ba.vn/d"];

  it("AC-2: giữ các bài đọc được khi còn ít nhất 3 bài từ 2 trang", async () => {
    const net = network((url) => (url.endsWith("/b") ? new Response("", { status: 404 }) : ok(page(url))));

    const read = await readSources({ urls, network: net });

    expect(read.urls).toEqual([urls[0], urls[2], urls[3]]);
    expect(read.source).toHaveLength(60);
  });

  it("AC-2: báo thiếu nguồn khi dưới 3 bài hoặc chỉ một trang", async () => {
    const twoLeft = network((url) => (url.endsWith("/a") || url.endsWith("/d") ? new Response("", { status: 500 }) : ok(page(url))));
    const oneSite = network((url) => ok(page(url)));
    const sameSite = ["https://bao-mot.vn/a", "https://www.bao-mot.vn/b", "https://m.bao-mot.vn/c"];

    await expect(readSources({ urls, network: twoLeft })).rejects.toThrow(SourceShortageError);
    await expect(readSources({ urls: sameSite, network: oneSite })).rejects.toThrow(SourceShortageError);
  });
});
