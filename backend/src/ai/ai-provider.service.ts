import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';
import type { ChatCompletionMessageParam } from 'openai/resources/chat/completions';
import { PrismaService } from '../prisma/prisma.service';

export interface ResolvedAiSettings {
  provider: string;
  model: string;
  baseUrl: string;
  apiKey: string;
  source: 'database' | 'env';
}

export interface ToolDefinition {
  name: string;
  description: string;
  /** JSON Schema for the tool's arguments object. */
  parameters: Record<string, unknown>;
}

export interface ToolCallLogEntry {
  name: string;
  args: Record<string, unknown>;
}

export interface ToolChatResult {
  answer: string;
  toolCalls: ToolCallLogEntry[];
}

export interface RawExtraction {
  intent: 'CREATE_TASK' | 'UPDATE_TASK' | 'UNKNOWN';
  assignee: string | null;
  title: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' | null;
  due_date: string | null;
  confidence: number;
}

export interface AiExtractionContext {
  users: { id: string; name: string; email: string }[];
  currentDate: string;
}

/**
 * Thin, provider-agnostic wrapper around an OpenAI-compatible chat completions
 * endpoint. Never hardcode a specific provider (e.g. "deepseek") here — the
 * base URL, API key and model are all config-driven so this works against any
 * OpenAI-compatible API.
 */
@Injectable()
export class AiProviderService {
  constructor(
    private config: ConfigService,
    private prisma: PrismaService,
  ) {}

  /**
   * The AiSettings singleton row (set from Settings in the UI) overrides the
   * AI_PROVIDER/AI_MODEL/AI_BASE_URL/AI_API_KEY env vars at runtime — no
   * server restart needed to switch providers. Falls back to env vars when
   * no row exists yet.
   */
  async resolveSettings(): Promise<ResolvedAiSettings> {
    const dbSettings = await this.prisma.aiSettings.findUnique({
      where: { id: 'singleton' },
    });
    if (dbSettings) {
      return {
        provider: dbSettings.provider,
        model: dbSettings.model,
        baseUrl: dbSettings.baseUrl,
        apiKey: dbSettings.apiKey,
        source: 'database',
      };
    }
    return {
      provider: this.config.get<string>('AI_PROVIDER') ?? '',
      model: this.config.get<string>('AI_MODEL') ?? '',
      baseUrl: this.config.get<string>('AI_BASE_URL') ?? '',
      apiKey: this.config.get<string>('AI_API_KEY') ?? '',
      source: 'env',
    };
  }

  private async getClient(): Promise<{ client: OpenAI; model: string }> {
    const settings = await this.resolveSettings();
    if (!settings.apiKey) {
      throw new ServiceUnavailableException(
        'AI provider is not configured — set it in Settings or AI_API_KEY in backend/.env (for a local provider like Ollama that ignores the key, any non-empty placeholder works)',
      );
    }
    if (!settings.model) {
      throw new ServiceUnavailableException(
        'AI provider is not configured — set a model in Settings or AI_MODEL in backend/.env',
      );
    }
    return {
      client: new OpenAI({ apiKey: settings.apiKey, baseURL: settings.baseUrl || undefined }),
      model: settings.model,
    };
  }

  /**
   * Fires one minimal completion against caller-supplied settings, bypassing
   * resolveSettings() entirely — used by the Settings "Test connection"
   * button to validate a provider/model/baseUrl/key combo before it's saved.
   */
  async testConnection(settings: {
    model: string;
    baseUrl: string;
    apiKey: string;
  }): Promise<{ success: boolean; message: string; latencyMs?: number }> {
    if (!settings.apiKey || !settings.model) {
      return { success: false, message: 'Model and API key are required.' };
    }
    const client = new OpenAI({ apiKey: settings.apiKey, baseURL: settings.baseUrl || undefined });
    const start = Date.now();
    try {
      const completion = await client.chat.completions.create({
        model: settings.model,
        messages: [
          { role: 'system', content: 'Reply with exactly one word: OK' },
          { role: 'user', content: 'ping' },
        ],
      });
      const latencyMs = Date.now() - start;
      const content = completion.choices[0]?.message?.content;
      if (!content) {
        return { success: false, message: 'Provider responded but returned no content.', latencyMs };
      }
      return { success: true, message: `Reachable — responded in ${latencyMs}ms.`, latencyMs };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { success: false, message: `Connection failed: ${message}` };
    }
  }

  async extractTask(
    text: string,
    context: AiExtractionContext,
  ): Promise<RawExtraction> {
    const { client, model } = await this.getClient();

    const memberNames =
      context.users.map((u) => u.name).join(', ') || '(no team members found)';

    const systemPrompt = `You are a task-extraction engine for a team task manager. Given a short piece of natural-language text from a user, extract a structured task proposal.

You MUST respond with ONLY valid JSON matching exactly this schema, with no prose, no markdown code fences, and no additional keys:
{
  "intent": "CREATE_TASK" | "UPDATE_TASK" | "UNKNOWN",
  "assignee": string | null,
  "title": string,
  "priority": "LOW" | "MEDIUM" | "HIGH" | "CRITICAL" | null,
  "due_date": string | null,
  "confidence": number
}

Rules:
- "assignee" should be the person's name exactly as mentioned in the text (or null if no one is mentioned). Do NOT try to resolve it to an ID or match it against the team list yourself — that is handled by application code afterwards. However, prefer matching the wording to one of these known team member names when the text is ambiguous or uses a nickname/partial name: ${memberNames}.
- "due_date" must be resolved from relative phrases (e.g. "tomorrow", "next Friday", "in 2 days") into an absolute date in "YYYY-MM-DD" format, using ${context.currentDate} as the reference value for "today". If no due date is mentioned, use null.
- "priority" should be inferred only from explicit urgency language (words like "urgent", "critical", "ASAP", "high priority" → HIGH or CRITICAL as appropriate; "low priority", "whenever", "no rush" → LOW). If there is no urgency signal in the text, use null — do NOT default to MEDIUM.
- "title" should be a concise, human-readable summary of the task itself.
- "intent" is CREATE_TASK when the text describes new work to be done, UPDATE_TASK when it describes a change to existing work, or UNKNOWN if the text does not clearly describe a task at all.
- "confidence" is your own confidence in this extraction, a number between 0 and 1.

Respond with ONLY the JSON object, nothing else.`;

    const userPrompt = `Text: "${text}"`;

    let content: string | null | undefined;
    try {
      const completion = await client.chat.completions.create({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        response_format: { type: 'json_object' },
      });
      content = completion.choices[0]?.message?.content;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new ServiceUnavailableException(
        `AI provider request failed: ${message}`,
      );
    }

    if (!content) {
      throw new ServiceUnavailableException(
        'AI provider returned an empty response',
      );
    }

    try {
      return JSON.parse(content) as RawExtraction;
    } catch {
      throw new ServiceUnavailableException(
        'AI provider did not return valid JSON',
      );
    }
  }

  /**
   * Same extraction as extractTask, but scans a long, unstructured document
   * (e.g. pasted meeting notes) for every distinct action item and returns
   * one RawExtraction per item, instead of assuming the whole input is a
   * single task.
   */
  async extractTasksBulk(
    text: string,
    context: AiExtractionContext,
  ): Promise<RawExtraction[]> {
    const { client, model } = await this.getClient();

    const memberNames =
      context.users.map((u) => u.name).join(', ') || '(no team members found)';

    const systemPrompt = `You are a task-extraction engine for a team task manager. You will be given a long, unstructured document — typically pasted meeting notes or a discussion transcript — that may describe zero, one, or many distinct action items. Identify EVERY distinct actionable task mentioned and extract one structured entry per task. Ignore pure status updates, FYI statements, and discussion that does not describe follow-up work.

You MUST respond with ONLY valid JSON matching exactly this schema, with no prose, no markdown code fences, and no additional keys:
{
  "tasks": [
    {
      "intent": "CREATE_TASK" | "UPDATE_TASK" | "UNKNOWN",
      "assignee": string | null,
      "title": string,
      "priority": "LOW" | "MEDIUM" | "HIGH" | "CRITICAL" | null,
      "due_date": string | null,
      "confidence": number
    }
  ]
}

Rules (apply to every item in "tasks"):
- "assignee" should be the person's name exactly as mentioned near that action item (or null if no one is clearly responsible). Do NOT resolve it to an ID yourself. Prefer matching wording to one of these known team member names when the text is ambiguous or uses a nickname/partial name: ${memberNames}.
- "due_date" must be resolved from relative phrases (e.g. "tomorrow", "next Friday", "by end of week") into an absolute date in "YYYY-MM-DD" format, using ${context.currentDate} as the reference value for "today". If no due date is mentioned for that item, use null.
- "priority" should be inferred only from explicit urgency language in that item's context. If there is no urgency signal, use null — do NOT default to MEDIUM.
- "title" should be a concise, human-readable summary of that single action item, not the whole document.
- "confidence" is your own confidence in that specific extraction, a number between 0 and 1.
- If the document contains no actionable items at all, return {"tasks": []}.

Respond with ONLY the JSON object, nothing else.`;

    const userPrompt = `Document:\n"""\n${text}\n"""`;

    let content: string | null | undefined;
    try {
      const completion = await client.chat.completions.create({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        response_format: { type: 'json_object' },
      });
      content = completion.choices[0]?.message?.content;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new ServiceUnavailableException(
        `AI provider request failed: ${message}`,
      );
    }

    if (!content) {
      throw new ServiceUnavailableException(
        'AI provider returned an empty response',
      );
    }

    try {
      const parsed = JSON.parse(content) as { tasks: RawExtraction[] };
      return Array.isArray(parsed.tasks) ? parsed.tasks : [];
    } catch {
      throw new ServiceUnavailableException(
        'AI provider did not return valid JSON',
      );
    }
  }

  /**
   * Plain-text (markdown) completion for narrative synthesis rather than
   * structured extraction — e.g. the daily standup summary. No JSON mode:
   * the caller wants prose, not a schema.
   */
  async complete(systemPrompt: string, userPrompt: string): Promise<string> {
    const { client, model } = await this.getClient();

    let content: string | null | undefined;
    try {
      const completion = await client.chat.completions.create({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      });
      content = completion.choices[0]?.message?.content;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new ServiceUnavailableException(
        `AI provider request failed: ${message}`,
      );
    }

    if (!content) {
      throw new ServiceUnavailableException(
        'AI provider returned an empty response',
      );
    }

    return content;
  }

  /**
   * Read-only tool-calling loop: the model can call any of `tools` to fetch
   * real data before answering. `executeTool` is the caller's dispatcher —
   * this method never touches application data itself, it only relays
   * tool-call requests and results between the model and the caller. Caps
   * at MAX_ITERATIONS round-trips so a confused model can't loop forever.
   */
  async chatWithTools(
    systemPrompt: string,
    userMessage: string,
    tools: ToolDefinition[],
    executeTool: (name: string, args: Record<string, unknown>) => Promise<unknown>,
  ): Promise<ToolChatResult> {
    const { client, model } = await this.getClient();
    const MAX_ITERATIONS = 5;

    const messages: ChatCompletionMessageParam[] = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userMessage },
    ];
    const toolCallLog: ToolCallLogEntry[] = [];

    const openAiTools = tools.map((t) => ({
      type: 'function' as const,
      function: { name: t.name, description: t.description, parameters: t.parameters },
    }));

    for (let i = 0; i < MAX_ITERATIONS; i++) {
      let completion;
      try {
        completion = await client.chat.completions.create({
          model,
          messages,
          tools: openAiTools,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        throw new ServiceUnavailableException(`AI provider request failed: ${message}`);
      }

      const message = completion.choices[0]?.message;
      if (!message) {
        throw new ServiceUnavailableException('AI provider returned an empty response');
      }
      messages.push(message);

      const toolCalls = message.tool_calls?.filter((tc) => tc.type === 'function') ?? [];
      if (toolCalls.length === 0) {
        return { answer: message.content ?? '', toolCalls: toolCallLog };
      }

      for (const toolCall of toolCalls) {
        let args: Record<string, unknown> = {};
        try {
          args = JSON.parse(toolCall.function.arguments || '{}');
        } catch {
          // Leave args empty if the model sent malformed JSON — the tool
          // executor will get a call with no arguments rather than crashing.
        }
        toolCallLog.push({ name: toolCall.function.name, args });

        let result: unknown;
        try {
          result = await executeTool(toolCall.function.name, args);
        } catch (err) {
          result = { error: err instanceof Error ? err.message : String(err) };
        }

        messages.push({
          role: 'tool',
          tool_call_id: toolCall.id,
          content: JSON.stringify(result),
        });
      }
    }

    throw new ServiceUnavailableException(
      'AI could not produce an answer within the allowed number of tool calls',
    );
  }

  /**
   * JSON-mode completion for an arbitrary caller-defined shape — unlike
   * extractTask/extractTasksBulk (fixed schema) this is a generic escape
   * hatch for one-off structured responses (e.g. workload rebalancing picks
   * a task id + reason). The caller is responsible for validating the
   * parsed shape; this only guarantees it's valid JSON.
   */
  async completeJson<T>(systemPrompt: string, userPrompt: string): Promise<T> {
    const { client, model } = await this.getClient();

    let content: string | null | undefined;
    try {
      const completion = await client.chat.completions.create({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        response_format: { type: 'json_object' },
      });
      content = completion.choices[0]?.message?.content;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new ServiceUnavailableException(`AI provider request failed: ${message}`);
    }

    if (!content) {
      throw new ServiceUnavailableException('AI provider returned an empty response');
    }

    try {
      return JSON.parse(content) as T;
    } catch {
      throw new ServiceUnavailableException('AI provider did not return valid JSON');
    }
  }
}
