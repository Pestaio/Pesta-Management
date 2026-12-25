# Where the others fail, and how World wins

Written 2026-12-24 from public sources only: EliseAI's own website, a public YouTube review, one EliseAI product
screen shown in a public YouTube video, and public reviews on G2, Capterra and TechCrunch. We copy what people need,
never anyone's screens, words, colours or art. Pesta World stays original.

## What the others are

- **EliseAI**: AI that answers prospects and residents (leasing, repairs, renewals, late rent). An add-on that sits on
  top of a PMS (Yardi, RealPage, Entrata). Sold through a demo call; there is no self-serve trial.
- **Buildium, AppFolio, Yardi Breeze**: the PMS itself (leases, rent, accounting, repairs). AppFolio has its own AI
  assistant.

## What people complain about

| Who | Complaint people repeat | Source |
| --- | --- | --- |
| EliseAI | Setup is slow: building the knowledge base and conversation flows takes the team's time | G2 |
| EliseAI | Wrong answers, even after the knowledge base was fixed | Reddit thread, via a blog |
| EliseAI | Floods prospects with information | Reddit thread, via a blog |
| EliseAI | Takes over conversations the office wanted to keep, and fails to hand others to a person | Reddit, TechCrunch |
| EliseAI | Books tours with key facts missing, such as the move-in date | TechCrunch |
| EliseAI | Does not say clearly that it is an AI | TechCrunch |
| EliseAI | Only talks; it is not the PMS, so the office works in two systems | review sites |
| EliseAI | Emergency call routing is set with technical words: "Call Forwarding", "Escalation i.e. Sequential Ring", "24/7 Number", schedules and retry counts | their own product screen, in a public video |
| Buildium | Glitches and slow pages; support answers in days | Capterra |
| Buildium, AppFolio, Yardi Breeze | Weak reports, above all rent roll and who owes | G2 (top dislike for AppFolio and Breeze) |
| AppFolio | Old looking screens, lag, weak messaging | Capterra, G2 |
| Yardi Breeze | Missing features compared with the big Yardi | G2 |

## How World answers each one

| Their failure | What World does now | What to build next |
| --- | --- | --- |
| Slow setup | The importer reads a Buildium, AppFolio or Yardi export by itself, matches the columns and shows a check before anything is saved | Saving waits on console ask 31. Then a "ready in 10 minutes" path: drop files, check, done |
| Wrong answers that stay wrong | Fact sheets per building come from Rules and facts | **Fix it in one tap**: on any answer, "This was wrong" opens the fact behind it; the fix is saved and the agent uses it from the next call (console ask 34). World's side built 2026-12-25, menu: Conversations, "Joy got this wrong" |
| Floods people with information | | Agents send short replies, one question at a time (console ask 35) |
| Takes over, or never hands over | Emergencies and lockouts pop up on the board | **Who has this conversation**: every thread shows Joy, Sarah, Mike or a person. "I'll take it" pauses the agent; "Give it back" hands it back (console ask 36). World's side built 2026-12-24, menu: Conversations |
| Tours booked without key facts | Showing calendar, leasing steps saved in World | **No tour without the four facts**: move-in date, budget, pets, which home. A showing card says what is missing, and "Ask Sarah to find out" (console ask 37 for Sarah to ask them first). World's side built 2026-12-24 |
| Does not say it is an AI | | Joy, Sarah and Mike say "I'm Pesta's AI assistant" in their first line (console ask 35) |
| Only an add-on | World is the whole office: buildings, residents, rent, repairs, vendors, landlords, leasing, portals | Keep adding; payments stay on hold until decided |
| Technical emergency routing | | **Who gets the emergency call**: a short list in plain words: "First call Ana. No answer in 2 minutes? Call Ben. Then the office line." Move names up and down. The console does the ringing (console ask 38). World's side built 2026-12-24, menu: Emergency calls |
| Weak reports | **Reports in one tap** (built 2026-12-24, menu: Reports): every home and its rent, who owes, empty homes, open repairs, hours saved. Each opens on screen and downloads as a spreadsheet | In a client's World the first four fill in once residents, leases, rent and repairs come over (console asks 16 and 31) |
| Glitches, slow, old screens | A light board game look, phone first, under 2 s | Keep the speed budget; screenshot every page before each release |
| Support takes days | **Help inside each page** (built 2026-12-25): a "How does this work?" button in the top bar of every page opens what the page is for and 3 or 4 steps, in plain words (`src/lib/world/page-help.ts`) | Keep each page's steps true when the page changes |

## What we sell against them

1. One place for everything, not an add-on.
2. Easy enough for a 10 year old: plain words, big buttons, no settings jargon.
3. Hours saved, counted in the open.
4. Set up from an export in minutes, not weeks of training.

EliseAI also answers phone calls (their "Voice Hub"), so voice alone is not what sets us apart. Simplicity and one
place for everything are.
