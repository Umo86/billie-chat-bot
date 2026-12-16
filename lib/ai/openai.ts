import "server-only";
import type { StructuredCall, StructuredResult } from "./provider";

export class OpenAIError extends Error {
  constructor(
    readonly code: "unavailable" | "refused" | "invalid_output" | "billing" | "not_configured",
    message: string,
  ) {
    super(message);
  }
}

export async function openAIRequest(call: StructuredCall): Promise<StructuredResult> {
  // The migration flag permits the old Vercel secret name for OpenAI keys only.
  const raw =
    process.env.OPENAI_API_KEY?.trim() ||
    (process.env.AI_PROVIDER?.trim() === "openai" ? process.env.ANTHROPIC_API_KEY?.trim() : "");
  if (!raw || !/^sk-(?!ant-)[a-zA-Z0-9_-]+$/.test(raw))
    throw new OpenAIError("not_configured", "Check OPENAI_API_KEY in Vercel");
  const started = Date.now();
  const models = [...new Set([call.model, call.fallbackModel].filter(Boolean))];
  for (const model of models) {
    if (!model?.startsWith("gpt-")) throw new OpenAIError("not_configured", "Invalid OpenAI model");
    const retry = model !== models.at(-1);
    let res: Response;
    try {
      res = await fetch("https://api.openai.com/v1/responses", {
        method: "POST",
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(call.timeoutMs ?? 45000),
        headers: { Authorization: "Bearer " + raw, "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          store: false,
          max_output_tokens: call.maxTokens,
          instructions: call.system,
          input: [call.knowledge, call.user].filter(Boolean).join("\n\n"),
          text: {
            format: { type: "json_schema", name: call.purpose, strict: true, schema: call.schema },
          },
        }),
      });
    } catch {
      if (retry && !call.timeoutMs) continue;
      throw new OpenAIError("unavailable", "OpenAI connection failed");
    }
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      const code = body?.error?.code;
      if (
        res.status === 429 &&
        (body?.error?.type === "insufficient_quota" ||
          [
            "insufficient_quota",
            "credit_balance_exhausted",
            "organization_spend_limit_exceeded",
            "api_key_spend_limit_exceeded",
            "project_spend_limit_exceeded",
            "organization_usage_limit_exceeded",
          ].includes(code))
      ) {
        throw new OpenAIError(
          "billing",
          code === "credit_balance_exhausted"
            ? "OpenAI API credits exhausted"
            : "OpenAI API usage limit reached",
        );
      }
      if (
        retry &&
        code !== "insufficient_quota" &&
        ([404, 408, 429].includes(res.status) || res.status >= 500)
      )
        continue;
      // Never persist provider error text, which can echo credentials or user content.
      const reason = [
        "insufficient_quota",
        "invalid_api_key",
        "model_not_found",
        "rate_limit_exceeded",
        "invalid_json_schema",
      ].includes(code)
        ? " " + code
        : "";
      throw new OpenAIError("unavailable", "OpenAI HTTP " + res.status + reason);
    }
    if (body?.status !== "completed" || !Array.isArray(body.output))
      throw new OpenAIError("invalid_output", "Incomplete OpenAI response");
    const content = body.output.flatMap(
      (item: { type: string; content?: { type: string; text?: string }[] }) =>
        item.type === "message" ? (item.content ?? []) : [],
    );
    if (content.some((item: { type: string }) => item.type === "refusal"))
      throw new OpenAIError("refused", "OpenAI declined to answer");
    const text = content.find((item: { type: string }) => item.type === "output_text")?.text;
    try {
      return {
        json: JSON.parse(text),
        model: body.model || model,
        latencyMs: Date.now() - started,
        usage: {
          inputTokens: body.usage.input_tokens,
          outputTokens: body.usage.output_tokens,
          cachedTokens: body.usage.input_tokens_details?.cached_tokens ?? 0,
          cacheWriteTokens: 0,
        },
      };
    } catch {
      throw new OpenAIError("invalid_output", "Invalid OpenAI response");
    }
  }
  throw new OpenAIError("unavailable", "OpenAI unavailable");
}
