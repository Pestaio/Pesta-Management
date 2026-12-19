import "server-only";
import type { Loaded } from "../source";
import type { CallWords } from "../model";
import { redact } from "../requests/intake";
import { callConsoleTool, consoleLink } from "./mcp";
import { consoleSlugOf } from "./world";

// One call in full for the office, read from the voice console when someone taps it (get_call, read only): what was
// said, line by line, and the recording to listen to. Codes, passwords, Social Security, card and bank numbers are
// taken out of every line (intake.ts redact), as everywhere in World. Nothing is kept.

const AGENT = /^(agent|ai|assistant|bot)\s*:\s*/i;
const CALLER = /^(user|caller|customer|human|prospect|resident)\s*:\s*/i;
const MAX_LINES = 400;

/** The transcript as lines, each said by the agent or the caller. Pure. */
export function transcriptLines(raw: unknown): CallWords["lines"] {
  if (typeof raw !== "string" || !raw.trim()) return [];
  const out: CallWords["lines"] = [];
  for (const line of raw.slice(0, 200_000).split(/\r?\n/)) {
    const t = line.trim();
    if (!t) continue;
    const who = AGENT.test(t) ? "agent" : CALLER.test(t) ? "caller" : null;
    const said = redact(t.replace(AGENT, "").replace(CALLER, "")).replace(/\s+/g, " ").trim().slice(0, 2000);
    if (!said) continue;
    const last = out.at(-1);
    // A line with no speaker goes on with the one before it.
    if (!who && last) last.text = `${last.text} ${said}`.slice(0, 4000);
    else out.push({ who, text: said });
    if (out.length >= MAX_LINES) break;
  }
  return out;
}

/** A link World may show: https only. */
const httpsOnly = (v: unknown) => (typeof v === "string" && /^https:\/\/[^\s"'<>]+$/.test(v) ? v : null);

export async function consoleCallWords(orgId: string, callId: string, env: NodeJS.ProcessEnv = process.env): Promise<Loaded<CallWords>> {
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(callId)) return { ok: false, missing: "That call is not in the list any more. Reload the page." };
  const slug = await consoleSlugOf(orgId, env);
  const base = consoleLink(env);
  if (!slug || !base) return { ok: false, missing: "This client's World is not open in Pesta World." };
  const r = await callConsoleTool<Record<string, unknown>>({ ...base, org: slug }, "get_call", { call_id: callId });
  if (!r.ok) return { ok: false, missing: r.problem };
  const c = r.value ?? {};
  const sec = typeof c.duration_sec === "number" && c.duration_sec > 0 ? Math.round(c.duration_sec) : null;
  return {
    ok: true,
    value: {
      lines: transcriptLines(c.transcript),
      agent: typeof c.agent === "string" ? c.agent.slice(0, 60) : null,
      recording: httpsOnly(c.recording),
      consoleUrl: httpsOnly(c.console_url),
      length: sec === null ? null : sec < 60 ? `${sec} sec` : `${Math.floor(sec / 60)} min ${sec % 60} sec`,
    },
  };
}
