import { createFileRoute } from "@tanstack/react-router";
import { GatewayError, streamChatCompletion } from "@lovable.dev/ai-gateway";
import { z } from "zod";
import { AGENT_SYSTEM_PROMPT, TOOL_SCHEMAS } from "@/lib/ai/tool-schemas";

/**
 * Relays the conversation to the LLM through the Lovable AI gateway and streams the reply
 * (text and tool calls) back as SSE. The key stays on the server. The system prompt and the
 * tool list are fixed here, so the endpoint cannot be used as a general-purpose chat proxy.
 */
const MODEL = "google/gemini-3.8-flash";
const MAX_MESSAGES = 40;
const MAX_CHARS = 60_000;

const ToolCallSchema = z.object({
  id: z.string().max(200),
  type: z.literal("function"),
  function: z.object({ name: z.string().max(64), arguments: z.string().max(4000) }),
});

const MessageSchema = z.discriminatedUnion("role", [
  z.object({ role: z.literal("user"), content: z.string().max(4000) }),
  z.object({
    role: z.literal("assistant"),
    content: z.string().max(8000).nullable(),
    tool_calls: z.array(ToolCallSchema).max(8).optional(),
  }),
  z.object({
    role: z.literal("tool"),
    tool_call_id: z.string().max(200),
    content: z.string().max(20_000),
  }),
]);

const BodySchema = z.object({ messages: z.array(MessageSchema).min(1).max(MAX_MESSAGES) });

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

export const Route = createFileRoute("/api/agent")({
  server: {
    handlers: {
      /** Lets the page show whether an agent is connected before the first question. */
      GET: () => json(200, { available: !!process.env["LOVABLE_API_KEY"], model: MODEL }),
      POST: async ({ request }) => {
        if (!process.env["LOVABLE_API_KEY"]) {
          return json(503, {
            error: "no_ai",
            message: "No language model is configured on the server (LOVABLE_API_KEY is not set).",
          });
        }
        let body: z.infer<typeof BodySchema>;
        try {
          body = BodySchema.parse(await request.json());
        } catch {
          return json(400, {
            error: "bad_request",
            message: "The request body is not a valid conversation.",
          });
        }
        if (JSON.stringify(body.messages).length > MAX_CHARS) {
          return json(413, {
            error: "too_long",
            message: "The conversation is too long. Start a new one.",
          });
        }
        try {
          const payload = {
            model: MODEL,
            messages: [{ role: "system", content: AGENT_SYSTEM_PROMPT }, ...body.messages],
            tools: TOOL_SCHEMAS.map(({ name, description, parameters }) => ({
              type: "function",
              function: { name, description, parameters },
            })),
            tool_choice: "auto",
            temperature: 0,
            max_tokens: 800,
          };
          const stream = await streamChatCompletion(
            payload as unknown as Parameters<typeof streamChatCompletion>[0],
            { signal: request.signal, maxRetries: 1 },
          );
          return stream.toResponse({
            headers: {
              "content-type": "text/event-stream; charset=utf-8",
              "cache-control": "no-store",
            },
          });
        } catch (err) {
          const message =
            err instanceof GatewayError
              ? `The AI gateway refused the request (${err.code}).`
              : "The language model could not be reached.";
          console.error(err);
          return json(502, { error: "gateway", message });
        }
      },
    },
  },
});
