// Pure, and safe in the browser.
//
// Help inside each page (docs/competitors.md): support at other property software takes days, so every page carries
// its own "How does this work?" with three or four short steps in plain words. Keep each step under 25 words, say
// what to tap with the words on the screen, and never promise what the page does not do.

import type { WorldView } from "@/components/world/TownHeader";

export interface PageHelp {
  /** "Conversations". */
  title: string;
  /** One sentence: what this page is for. */
  what: string;
  /** Three or four steps, in order. */
  steps: string[];
}

/** A page's help: its view, or a client's own Leasing page, which works from the voice console. */
export type HelpKey = WorldView | "clientLeasing";

export const PAGE_HELP: Record<HelpKey, PageHelp> = {
  board: {
    title: "The board",
    what: "Your whole portfolio as a little town. Each colored area is a landlord, and each house or tower is a building.",
    steps: [
      "Tap a building to open its card: homes, people, requests and repairs.",
      "Tap Needs you now to see the few things a person has to do today.",
      "Drag to move around the town. Use + and − to zoom and the arrows to turn it.",
      "Tap Key to see what each color and sign means.",
    ],
  },
  real: {
    title: "The real map",
    what: "Your buildings on a real map, at their real addresses.",
    steps: ["Drag to move and pinch or scroll to zoom.", "Tap a building to open its card.", "Tap Game board to go back to the little town."],
  },
  map: {
    title: "The map",
    what: "Where your buildings are, so you can see them all at once.",
    steps: ["Drag to move and pinch or scroll to zoom.", "Tap a building to open its card.", "Pick another property manager at the top to see their buildings."],
  },
  list: {
    title: "Properties",
    what: "Every building in one list, the same ones as on the board.",
    steps: ["Find a building by its name or address.", "Tap a building to open its card.", "The numbers at the top count your buildings, homes and how many are occupied."],
  },
  landlords: {
    title: "Landlords",
    what: "Every landlord whose buildings you look after.",
    steps: ["Tap a landlord to see their buildings.", "The numbers show how many homes each one has and how many are occupied.", "A landlord sees only their own buildings in their portal."],
  },
  leasing: {
    title: "Leasing",
    what: "Sarah answers everyone looking for a home and books their showings.",
    steps: [
      "Needs you now lists showings nobody can do yet. Give each one to someone.",
      "Each showing says if Sarah has all four facts: move in, budget, pets and which home.",
      "Missing one? Open the showing and tap Ask Sarah to find out.",
      "After a showing, tap whether they came, so Sarah can follow up.",
    ],
  },
  clientLeasing: {
    title: "Leasing",
    what: "Everyone who called your leasing agent about a home, and the tours they booked.",
    steps: [
      "Call them back lists people who want to see a home. Call them and pick a time together.",
      "Tours booked shows each tour. The person chose the time; your team confirms it.",
      "Open a person and tap Update to write down what happened.",
      "Homes for rent is the same list your leasing agent quotes to callers.",
    ],
  },
  results: {
    title: "Performance",
    what: "What your agents did for you, and how many work hours that saved.",
    steps: ["The big line at the top counts the calls and messages your agents answered in the last 7 days.", "Hours saved is the time your team did not spend on those calls.", "The tiles below show calls after hours, how fast the agents answered and how people reached you."],
  },
  reports: {
    title: "Reports",
    what: "Every report in one tap: rent, who owes, empty homes, open repairs and hours saved.",
    steps: ["Tap a report to see it on the screen.", "Tap Download to get it as a spreadsheet for Excel or Google Sheets.", "A report with no data yet says what it is waiting for."],
  },
  emergency: {
    title: "Emergency calls",
    what: "Who Mike calls, in order, when a resident reports a flood, a fire, no heat or a lockout.",
    steps: [
      "Add the people who should get the call, fastest first.",
      "Move a name up or down to change the order.",
      "Pick how long to wait before calling the next person.",
      "Tap Use this list. Mike calls them; World never calls anyone itself.",
    ],
  },
  conversations: {
    title: "Conversations",
    what: "Everyone who talked with your agents lately, and who has each conversation.",
    steps: [
      "Tap I'll take it to answer someone yourself. The agent stops answering them.",
      "Call them from your phone, then tap Give back so the agent answers again.",
      "Did an agent say something wrong? Open the talk and tap the button that says they got it wrong.",
      "Write what is right and save. The agents use it from the next call.",
    ],
  },
  residents: {
    title: "Residents",
    what: "Everyone who lives in your buildings or is about to move in.",
    steps: ["Find anyone by name, address, unit or landlord.", "Use Show only to see just the people you need.", "Tap a person to see more about them."],
  },
  repairs: {
    title: "Repairs",
    what: "Every open repair. Joy opens one for each request, and Mike handles emergencies.",
    steps: ["Emergencies come first. Mike is already on each one.", "Tap a repair to see who is doing it.", "No news from a vendor? Tap Ask for an update and the agents ask them for you."],
  },
  rent: {
    title: "Rent",
    what: "This month's rent: what came in and who still owes.",
    steps: [
      "Tap a landlord to see who owes in their buildings.",
      "Tap Remind and the agent reminds them for you. Nobody is reminded twice in 3 days.",
      "Payments happen on your own payment page, never here.",
    ],
  },
  vendors: {
    title: "Vendors",
    what: "The people who fix things. Each one covers their trade in their city.",
    steps: ["Find a vendor by name, trade or city.", "Use Show only to see just the vendors you need.", "Joy sends them the jobs. World never texts or emails them itself."],
  },
};

/** The help for a page. Every page has one. */
export const helpFor = (key: HelpKey): PageHelp => PAGE_HELP[key];
