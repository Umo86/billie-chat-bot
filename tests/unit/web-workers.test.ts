import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchPage, UnsafeUrlError } from "@/lib/knowledge/web";

/** The Workers path of fetchPage: fetch() with manual redirects, no sockets. */

type Call = { url: string; init: RequestInit };
let calls: Call[];

function stubFetch(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  calls = [];
  vi.stubGlobal("fetch", async (input: string | URL, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, init });
    return handler(url, init);
  });
}

const html = (body: string, headers: Record<string, string> = {}) =>
  new Response(body, {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8", ...headers },
  });
const redirect = (to: string, status = 302) =>
  new Response(null, { status, headers: { location: to } });

async function refused(p: Promise<unknown>, message: string) {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(UnsafeUrlError);
  expect((err as Error).message).toBe(message);
}

beforeEach(() => {
  vi.stubGlobal("navigator", { userAgent: "Cloudflare-Workers" });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fetchPage on Cloudflare Workers", () => {
  it("fetches a normal page with the same result shape and headers", async () => {
    stubFetch(() => html("<h1>Hello £</h1>"));
    const page = await fetchPage("https://example.com/info");
    expect(page).toEqual({
      url: "https://example.com/info",
      contentType: "text/html; charset=utf-8",
      body: "<h1>Hello £</h1>",
    });
    expect(calls).toHaveLength(1);
    const init = calls[0].init;
    expect(init.redirect).toBe("manual");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    const headers = new Headers(init.headers);
    expect(headers.get("user-agent")).toBe("BillieBot/1.0 (+knowledge base reader)");
    expect(headers.get("accept")).toBe("text/html,application/xhtml+xml,text/plain;q=0.9");
  });

  it("asks for XML when reading a sitemap", async () => {
    stubFetch(() => new Response("<urlset/>", { headers: { "content-type": "application/xml" } }));
    const page = await fetchPage("https://example.com/sitemap.xml", { kind: "sitemap" });
    expect(page.body).toBe("<urlset/>");
    expect(new Headers(calls[0].init.headers).get("accept")).toBe(
      "application/xml,text/xml,text/plain;q=0.9",
    );
  });

  it("follows redirects itself and reports the final address", async () => {
    stubFetch((url) => {
      if (url === "https://example.com/old") return redirect("/new", 301);
      if (url === "https://example.com/new") return redirect("https://www.example.com/page");
      return html("moved");
    });
    const page = await fetchPage("https://example.com/old");
    expect(page.url).toBe("https://www.example.com/page");
    expect(page.body).toBe("moved");
    expect(calls.map((c) => c.url)).toEqual([
      "https://example.com/old",
      "https://example.com/new",
      "https://www.example.com/page",
    ]);
  });

  it("refuses a private start address without fetching", async () => {
    stubFetch(() => html("secret"));
    await refused(
      fetchPage("http://169.254.169.254/latest"),
      "That address isn't on the public web.",
    );
    expect(calls).toHaveLength(0);
  });

  it.each([
    "http://169.254.169.254/latest/meta-data",
    "http://10.0.0.5/admin",
    "http://localhost/",
    "http://[::1]/",
    "http://[::ffff:127.0.0.1]/",
  ])("refuses a redirect to %s", async (target) => {
    stubFetch((url) => (url === "https://example.com/" ? redirect(target) : html("secret")));
    await refused(fetchPage("https://example.com/"), "That address isn't on the public web.");
    expect(calls).toHaveLength(1);
  });

  it("refuses a redirect to a non-standard port", async () => {
    stubFetch(() => redirect("https://example.com:8443/"));
    await refused(
      fetchPage("https://example.com/"),
      "Only standard web ports (80 and 443) are allowed.",
    );
    expect(calls).toHaveLength(1);
  });

  it("refuses a redirect that isn't http or https", async () => {
    stubFetch(() => redirect("file:///etc/passwd"));
    await refused(fetchPage("https://example.com/"), "Only http and https addresses can be added.");
    expect(calls).toHaveLength(1);
  });

  it("stops after three redirects", async () => {
    let n = 0;
    stubFetch(() => redirect(`/hop${++n}`));
    await refused(fetchPage("https://example.com/"), "That page redirects too many times.");
    expect(calls).toHaveLength(4);
  });

  it("stops reading a page over 5 MB", async () => {
    let cancelled = false;
    const chunk = new Uint8Array(1024 * 1024).fill(97);
    let sent = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        // Endless: only the cap stops it.
        sent++;
        controller.enqueue(chunk);
      },
      cancel() {
        cancelled = true;
      },
    });
    stubFetch(() => new Response(stream, { headers: { "content-type": "text/html" } }));
    await refused(fetchPage("https://example.com/big"), "That page is over 5 MB.");
    expect(cancelled).toBe(true);
    expect(sent).toBeLessThan(10);
  });

  it("accepts a page of exactly 5 MB", async () => {
    stubFetch(() => html("a".repeat(5 * 1024 * 1024)));
    const page = await fetchPage("https://example.com/edge");
    expect(page.body.length).toBe(5 * 1024 * 1024);
  });

  it("maps a timeout to the same error as Node", async () => {
    stubFetch(() => {
      throw new DOMException("The operation timed out.", "TimeoutError");
    });
    await refused(fetchPage("https://example.com/slow"), "That page took too long to load.");
  });

  it("maps an abort while reading the body to the same error", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("<p>"));
        controller.error(new DOMException("The operation was aborted.", "AbortError"));
      },
    });
    stubFetch(() => new Response(stream, { headers: { "content-type": "text/html" } }));
    await refused(fetchPage("https://example.com/slow"), "That page took too long to load.");
  });

  it("maps a network failure to the same error as Node", async () => {
    stubFetch(() => {
      throw new TypeError("fetch failed");
    });
    await refused(fetchPage("https://example.com/"), "That page couldn't be loaded.");
  });

  it("keeps the error and content-type checks", async () => {
    stubFetch(
      () => new Response("nope", { status: 404, headers: { "content-type": "text/html" } }),
    );
    await refused(
      fetchPage("https://example.com/missing"),
      "That page answered with an error (404).",
    );

    stubFetch(() => new Response("%PDF", { headers: { "content-type": "application/pdf" } }));
    await refused(
      fetchPage("https://example.com/file.pdf"),
      "That address isn't a web page. Upload the file itself instead.",
    );
  });
});
