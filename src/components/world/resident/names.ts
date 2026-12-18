/** "Joy, Sarah and Mike": the agents' own names, as the console has them. */
export function namesOf(agents: { name: string }[]): string {
  const n = agents.map((a) => a.name);
  return n.length > 1 ? `${n.slice(0, -1).join(", ")} and ${n[n.length - 1]}` : (n[0] ?? "Our agents");
}
