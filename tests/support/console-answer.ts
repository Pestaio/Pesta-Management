// A tool answer exactly as the voice console's /api/mcp route sends it (app-pesta-io src/app/api/mcp/route.ts and
// src/lib/api-tools.ts): list tools answer { calls: [...] }, { agents: [...] }, { clients: [...] }; other tools answer
// their object as it is; structuredContent is that object.
const LIST_KEY: Record<string, string> = { list_calls: "calls", list_agents: "agents", list_clients: "clients" };

export function consoleAnswer(id: unknown, tool: string, v: unknown): Response {
  const data = Array.isArray(v) && LIST_KEY[tool] ? { [LIST_KEY[tool]]: v } : v;
  const structuredContent = data && typeof data === "object" && !Array.isArray(data) ? data : { result: data };
  return Response.json({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(data, null, 2) }], structuredContent, isError: false } });
}
