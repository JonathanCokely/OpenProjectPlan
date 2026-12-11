// AI crawlers and browsing agents that name themselves in their User-Agent header.
// Requests from them are treated like AI agents for each project's AI-agent setting,
// and robots.txt asks them to stay out of projects that don't allow AI agents.
// Agents that don't identify themselves can't be recognized; the MCP connector and
// these names are what the setting can enforce.

export const AI_AGENT_USER_AGENTS = [
  // OpenAI
  "GPTBot",
  "ChatGPT-User",
  "OAI-SearchBot",
  "ChatGPT Agent",
  "Operator",
  // Anthropic
  "ClaudeBot",
  "Claude-User",
  "Claude-SearchBot",
  "Claude-Web",
  "anthropic-ai",
  // Others
  "PerplexityBot",
  "Perplexity-User",
  "Google-Extended",
  "GoogleAgent-Mariner",
  "Gemini-Deep-Research",
  "Google-CloudVertexBot",
  "Applebot-Extended",
  "Amazonbot",
  "meta-externalagent",
  "meta-externalfetcher",
  "FacebookBot",
  "CCBot",
  "Bytespider",
  "cohere-ai",
  "cohere-training-data-crawler",
  "MistralAI-User",
  "DuckAssistBot",
  "YouBot",
  "Diffbot",
  "AI2Bot",
  "Ai2Bot-Dolma",
  "Timpibot",
  "ImagesiftBot",
  "omgili",
  "PanguBot",
  "Kangaroo Bot",
  "Devin",
] as const;

const pattern = new RegExp(
  AI_AGENT_USER_AGENTS.map((name) => name.replace(/[.*+?^${}()|[\]\\-]/g, "\\$&").replace(/ /g, "[ _-]?")).join("|"),
  "i",
);

/** The AI agent's name when the User-Agent belongs to one, otherwise undefined. */
export function detectAiAgent(userAgent: string | null | undefined): string | undefined {
  if (!userAgent) return undefined;
  const match = pattern.exec(userAgent);
  return match ? match[0] : undefined;
}

/** Crawlers, link previewers, and headless browsers: not counted as views of an embed. */
const BOT_PATTERN = /bot\b|bot\/|crawl|spider|slurp|preview|facebookexternalhit|embedly|iframely|headlesschrome|lighthouse|curl\/|wget\/|python-requests|node-fetch|axios\//i;

export function isLikelyBot(userAgent: string | null | undefined): boolean {
  if (!userAgent) return true;
  return Boolean(detectAiAgent(userAgent)) || BOT_PATTERN.test(userAgent);
}
