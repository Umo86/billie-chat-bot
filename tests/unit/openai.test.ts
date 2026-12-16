import { afterEach, describe, expect, it, vi } from "vitest";
import { aiProvider } from "@/lib/config";
import { modelFor, fallbackFor } from "@/lib/ai/models";
import { structured, type StructuredCall } from "@/lib/ai/provider";
import { answerJsonSchema } from "@/lib/ai/schemas";
import { costMicros } from "@/lib/ai/pricing";
const request: StructuredCall = {
  purpose: "answer",
  model: "gpt-5.4-mini",
  fallbackModel: "gpt-5.4",
  system: "rules",
  knowledge: "manual",
  user: "question",
  schema: answerJsonSchema,
  maxTokens: 700,
  fake: { purpose: "answer", question: "question", passages: [], alwaysHuman: [] },
};
function mock() {
  vi.stubEnv("AI_PROVIDER", "openai");
  vi.stubEnv("OPENAI_API_KEY", "sk-proj-example");
  const send = vi.fn();
  vi.stubGlobal("fetch", send);
  return send;
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
describe("OpenAI support", () => {
  it("uses provider-specific defaults and never sends misplaced keys to Anthropic", () => {
    expect(aiProvider({ ANTHROPIC_API_KEY: "sk-proj-example" })).toBe("none");
    const env = { AI_PROVIDER: "openai" };
    expect(modelFor("fast", { fast: "claude-haiku-5-5" }, env)).toBe("gpt-5.4-mini");
    expect(fallbackFor("fast", {}, env)).toBe("gpt-5.4");
    expect(
      costMicros("gpt-5.4-mini-2026-03-17", {
        input: 1000,
        cacheRead: 1000,
        output: 100,
        cacheWrite: 0,
      }),
    ).toBe(1275);
  });
  it("requests strict output without storage and tracks cached tokens", async () => {
    const send = mock();
    send.mockResolvedValue(
      Response.json({
        status: "completed",
        output: [{ type: "message", content: [{ type: "output_text", text: '{"answer":"ok"}' }] }],
        usage: { input_tokens: 30, output_tokens: 2, input_tokens_details: { cached_tokens: 10 } },
      }),
    );
    const result = await structured(request);
    expect(result.usage.cachedTokens).toBe(10);
    expect(result.json).toEqual({ answer: "ok" });
    expect(send.mock.calls[0][0]).toBe("https://api.openai.com/v1/responses");
    expect(JSON.parse(send.mock.calls[0][1].body)).toMatchObject({
      store: false,
      text: { format: { strict: true, schema: answerJsonSchema } },
    });
  });
  it("redacts upstream errors and never retries a bad credential", async () => {
    const send = mock();
    send.mockResolvedValue(
      Response.json(
        { error: { code: "invalid_api_key", message: "secret data" } },
        { status: 401 },
      ),
    );
    await expect(structured(request)).rejects.toMatchObject({
      message: "OpenAI HTTP 401 invalid_api_key",
    });
    expect(send).toHaveBeenCalledTimes(1);
  });
  it("does not retry exhausted credits on a second model", async () => {
    const send = mock();
    send.mockResolvedValue(
      Response.json(
        { error: { code: "credit_balance_exhausted", type: "insufficient_quota" } },
        { status: 429 },
      ),
    );
    await expect(structured(request)).rejects.toMatchObject({ code: "billing" });
    expect(send).toHaveBeenCalledTimes(1);
  });
  it("only falls back within OpenAI and respects refusals", async () => {
    const send = mock();
    send.mockResolvedValueOnce(new Response(null, { status: 503 })).mockResolvedValueOnce(
      Response.json({
        status: "completed",
        output: [{ type: "message", content: [{ type: "refusal" }] }],
      }),
    );
    await expect(structured(request)).rejects.toMatchObject({ code: "refused" });
    expect(JSON.parse(send.mock.calls[1][1].body).model).toBe("gpt-5.4");
  });
});
