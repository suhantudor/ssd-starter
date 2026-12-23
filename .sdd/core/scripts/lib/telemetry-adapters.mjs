/**
 * Normalize a transcript / telemetry JSONL entry from multiple agent formats:
 *  - Antigravity: `model`, `input_tokens`, `cache_read_tokens`, `output_tokens`
 *  - Claude Code: `message.model`, `message.usage.{input_tokens, cache_creation_input_tokens, cache_read_input_tokens, output_tokens}`
 *  - Codex / OpenAI: `model`, `usage.{prompt_tokens, completion_tokens, prompt_tokens_details.cached_tokens, completion_tokens_details.reasoning_tokens}`
 *  - OpenTelemetry gen_ai.*: `attributes["gen_ai.request.model"]`, `attributes["gen_ai.usage.*"]`
 */
export function normalizeTranscriptEntry(entry) {
  if (!entry || typeof entry !== "object") {
    return {
      model: "",
      inputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      outputTokens: 0,
      reasoningTokens: 0,
      toolCalls: 0,
      failedToolCall: false,
      createdAt: null,
    };
  }

  const createdAt = entry.created_at || entry.timestamp || entry.timeUnixNano || null;
  const failedToolCall =
    (typeof entry.exit_code === "number" && entry.exit_code !== 0) ||
    entry.is_error === true ||
    entry.error === true;

  // 1. Antigravity native format
  if (typeof entry.model === "string" && entry.model.length > 0 && !entry.usage && !entry.message?.usage) {
    return {
      model: entry.model,
      inputTokens: Number(entry.input_tokens || 0),
      cacheReadTokens: Number(entry.cache_read_tokens || 0),
      cacheWriteTokens: Number(entry.cache_write_tokens || entry.cache_creation_input_tokens || 0),
      outputTokens: Number(entry.output_tokens || 0),
      reasoningTokens: Number(entry.reasoning_tokens || 0),
      toolCalls: Array.isArray(entry.tool_calls) ? entry.tool_calls.length : 0,
      failedToolCall,
      createdAt,
    };
  }

  // 2. Claude Code JSONL format
  if (entry.message && typeof entry.message === "object" && entry.message.usage) {
    const u = entry.message.usage;
    const contentBlocks = Array.isArray(entry.message.content) ? entry.message.content : [];
    const toolUses = contentBlocks.filter((b) => b && b.type === "tool_use").length;
    return {
      model: String(entry.message.model || entry.model || ""),
      inputTokens: Number(u.input_tokens || 0),
      cacheReadTokens: Number(u.cache_read_input_tokens || 0),
      cacheWriteTokens: Number(u.cache_creation_input_tokens || 0),
      outputTokens: Number(u.output_tokens || 0),
      reasoningTokens: Number(u.reasoning_tokens || 0),
      toolCalls: toolUses || (Array.isArray(entry.tool_calls) ? entry.tool_calls.length : 0),
      failedToolCall,
      createdAt,
    };
  }

  // 3. Codex / OpenAI format
  if (entry.usage && typeof entry.usage === "object") {
    const u = entry.usage;
    const cached = Number(u.prompt_tokens_details?.cached_tokens ?? u.cache_read_tokens ?? 0);
    const promptTotal = Number(u.prompt_tokens ?? u.input_tokens ?? 0);
    const inputTokens = u.prompt_tokens !== undefined ? Math.max(0, promptTotal - cached) : promptTotal;
    const reasoningTokens = Number(u.completion_tokens_details?.reasoning_tokens ?? u.reasoning_tokens ?? 0);
    return {
      model: String(entry.model || entry.response?.model || ""),
      inputTokens,
      cacheReadTokens: cached,
      cacheWriteTokens: Number(u.cache_creation_input_tokens ?? u.cache_write_tokens ?? 0),
      outputTokens: Number(u.completion_tokens ?? u.output_tokens ?? 0),
      reasoningTokens,
      toolCalls: Array.isArray(entry.tool_calls) ? entry.tool_calls.length : 0,
      failedToolCall,
      createdAt,
    };
  }

  // 4. OpenTelemetry gen_ai.* span format
  const attrs = entry.attributes && typeof entry.attributes === "object" ? entry.attributes : null;
  if (attrs && (attrs["gen_ai.request.model"] || attrs["gen_ai.response.model"])) {
    return {
      model: String(attrs["gen_ai.response.model"] || attrs["gen_ai.request.model"] || ""),
      inputTokens: Number(attrs["gen_ai.usage.input_tokens"] || 0),
      cacheReadTokens: Number(attrs["gen_ai.usage.cache_read_tokens"] || 0),
      cacheWriteTokens: Number(attrs["gen_ai.usage.cache_creation_tokens"] || 0),
      outputTokens: Number(attrs["gen_ai.usage.output_tokens"] || 0),
      reasoningTokens: Number(attrs["gen_ai.usage.reasoning_tokens"] || 0),
      toolCalls: Number(attrs["gen_ai.usage.tool_calls"] || 0),
      failedToolCall: failedToolCall || attrs["error.type"] !== undefined,
      createdAt,
    };
  }

  return {
    model: "",
    inputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    outputTokens: 0,
    reasoningTokens: 0,
    toolCalls: Array.isArray(entry.tool_calls) ? entry.tool_calls.length : 0,
    failedToolCall,
    createdAt,
  };
}
