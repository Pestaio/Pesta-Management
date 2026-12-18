// The console's calls, as its MCP tool list_calls gives them, turned into the same steps the console's intake posts
// (src/lib/world/requests/intake.ts). Each one goes through parseEvent, so the same checks apply and codes, card and
// bank numbers are taken out before anything is kept. Pure: no I/O.
//
// A call becomes one request, "call-<id>": received (who called, about what, where), answered (by the agent), and,
// when the agent filed it so, a work order, or a note of the tour the caller booked. The caller's phone number is not
// kept: World does not need it, and the console still has it.
import { parseEvent, type ConsoleEvent } from "../requests/intake";

/** One call as list_calls returns it. Every field may be missing or null; nothing is guessed. */
export interface ConsoleCall {
  id?: unknown;
  at?: unknown;
  agent?: unknown;
  channel?: unknown;
  outcome?: unknown;
  filed_as?: unknown;
  summary?: unknown;
  caller_name?: unknown;
  caller_type?: unknown;
  property?: unknown;
  unit?: unknown;
  call_type?: unknown;
  urgent?: unknown;
  booking?: unknown;
}

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

const CHANNEL: Record<string, string> = { voice: "call", phone: "call", call: "call", sms: "sms", text: "sms", email: "email", web: "web_chat", widget: "web_chat", chat: "web_chat" };

/** What the call was about, from how the agent or the office filed it. */
export function kindOf(c: ConsoleCall): "maintenance" | "emergency" | "leasing" | "rent" | "question" | "other" {
  const words = [c.call_type, c.filed_as, c.outcome].map(str).filter(Boolean).join(" ").toLowerCase();
  if (c.urgent === true || /emergenc/.test(words)) return "emergency";
  if (/work_order|maintenance|repair/.test(words)) return "maintenance";
  if (/tour|lead|leasing|showing|prospect|booked/.test(words) || str(c.caller_type) === "prospect") return "leasing";
  if (/rent|payment|balance/.test(words)) return "rent";
  if (/spam|no_contact/.test(words)) return "other";
  return "question";
}

/** "123 Main St, Springfield, CA 94110": the street part and the ZIP, when the text has both. */
export function placeOf(text: string | null): { address: string; zip: string } | null {
  if (!text) return null;
  const zip = text.match(/\b(\d{5})(?:-\d{4})?\b(?!.*\b\d{5}\b)/)?.[1];
  if (!zip) return null;
  const address = text.split(",")[0].trim();
  return address && /\d/.test(address) ? { address, zip } : null;
}

/** The steps for one call, checked like any posted event. Calls the console cannot date or name are skipped. */
export function callEvents(c: ConsoleCall, now = Date.now()): ConsoleEvent[] {
  const id = str(c.id);
  const at = str(c.at);
  if (!id || !at || !/^[A-Za-z0-9_.:-]{1,100}$/.test(id) || !Number.isFinite(Date.parse(at))) return [];
  const request = `call-${id}`;
  const agent = str(c.agent);
  const place = placeOf(str(c.property));
  const unit = str(c.unit);
  const role = str(c.caller_type) === "prospect" ? "lead" : str(c.caller_type) === "resident" ? "resident" : "other";
  const kind = kindOf(c);
  const summary = str(c.summary);
  const wire: Record<string, unknown>[] = [
    {
      event_id: `${request}-received`, request_id: request, at, step: "received",
      channel: CHANNEL[(str(c.channel) ?? "voice").toLowerCase()] ?? "call",
      kind,
      from: { name: str(c.caller_name), role },
      about: summary ?? (kind === "leasing" ? "Asked about renting a home" : "A call to the office"),
      ...(place ? { property: { ...place, unit } } : {}),
    },
  ];
  // The agent picks up as the call starts.
  if (agent) wire.push({ event_id: `${request}-answered`, request_id: request, at, step: "answered", by: { name: agent, agent: true } });
  const filed = [str(c.filed_as), str(c.outcome)];
  if (filed.includes("work_order") && summary) wire.push({ event_id: `${request}-wo`, request_id: request, at, step: "work_order", by: { name: agent ?? "Agent", agent: true }, problem: summary });
  const b = c.booking && typeof c.booking === "object" ? (c.booking as Record<string, unknown>) : null;
  if (b) {
    // The console keeps the day and time as the caller said them ("Thu Oct 30, 10am"), so this is a note, not a calendar entry.
    const what = [str(b.what), str(b.when_text)].filter(Boolean).join(", ");
    wire.push({ event_id: `${request}-booked`, request_id: request, at, step: "note", by: { name: agent ?? "Agent", agent: true }, text: what ? `Booked: ${what}.` : "Booked an appointment." });
  }
  // The agent settled it on the call: nothing is left for a person. An emergency stays open until the office closes it.
  if (filed.includes("resolved") && kind !== "emergency") wire.push({ event_id: `${request}-closed`, request_id: request, at, step: "closed", by: { name: agent ?? "Agent", agent: true } });
  const out: ConsoleEvent[] = [];
  for (const w of wire) {
    const p = parseEvent(w, now);
    if (p.ok) out.push(p.event);
  }
  // Without its first step a request cannot be shown, so a call whose first step was refused is skipped whole.
  return out[0]?.step === "received" ? out : [];
}
