# What the console needs to do next (checklist)

Written 2026-12-25 for whoever builds the Pesta console (app-pesta-io). Short version of `docs/console-asks.md`
items 31 and 34 to 39. Pesta World's side of each one is built and live; each starts working for real clients when
the console does its part. Pesta World never calls, texts or emails anyone: the console's agents do.

Order: safety first, then what clients notice most.

## How the console talks to Pesta World

- **Sign in**: every request to Pesta World sends `Authorization: Bearer <PESTA_WORLD_INTAKE_SECRET>`. A wrong or
  missing secret gets 401.
- **Read a client's settings**: add `?client=<the client's console slug>` to the addresses below.
- **Send events to Pesta World**: `POST /world/api/console` (the ops events World already reads).
- Pesta World only reads with these addresses. Nothing in them changes the console.

## 1. Emergency calls: ring the list in order (ask 38)

Why: a resident with a flood at 2 AM must reach a person. Today Pesta World saves the list, but nobody rings it.

- [ ] Read each client's list: `GET /world/api/console/on-call?client=<slug>`, one list per property manager:
      `call_in_order` (name, phone), `wait_minutes`, `when` (`always` or `office_closed`), `after_last`.
- [ ] When Mike takes an emergency (flood, fire, gas, no heat, lockout), ring the people in order. Wait
      `wait_minutes` for each one, then the next. After the last, start again.
- [ ] With `when: office_closed`, ring the list only outside office hours.

Test: save a list in a client's Pesta World under Emergency calls, call in an emergency as a resident, and check that
the first person's phone rings.

## 2. Chat like a real person, with photos, everything logged (ask 39, joins asks 11, 21 and 26)

Why: a resident wants to text Joy, Sarah or Mike the way they text a friend: type, send a photo, get an answer while
they are still there. Today the portal can call the agents and send photos to any of the three (a photo sent to Mike
opens a work order), but there is no live typing chat yet.

- [ ] A typing mode on each agent's page, `/embed/<key>?mode=chat`, for Joy, Sarah and Mike. Answers come in
      seconds, short and warm like a person (item 4), with the same knowledge and tools as on the phone.
- [ ] In `list_agents`, `website_chat: true` for each agent that takes typed messages. Pesta World then shows
      "Chat here" in the resident portal.
- [ ] Photos and short videos in the same chat, to any of the three. The agent looks at them and answers in the chat.
      A repair photo goes to Mike in the same conversation, without starting over.
- [ ] The agent knows who is writing: Pesta World signs who the resident is and which home (ask 11), so the agent
      never asks for the address.
- [ ] Everything is logged as it happens: each message, photo and step goes to Pesta World on one request
      (`POST /world/api/console`), and the chat shows in `list_calls` with `channel: "web_chat"`. The office sees it
      in Conversations and on the request, and the resident under My requests.
- [ ] Never ask for or keep a photo of an ID, a card, papers or a face.

Test: in the resident portal, pick Mike, type "my kitchen sink is leaking" and send a photo. Mike answers within
seconds in the chat, and the office sees the request in Pesta World with the photo and Mike's note on it.

## 3. Who has this conversation: stop answering a caller a person took (ask 36)

Why: other AI agents keep talking after a person stepped in. Pesta World's office taps "I'll take it" in Conversations.

- [ ] Read who holds each caller: `GET /world/api/console/handoffs?client=<slug>`. Each caller has `held_by`
      (`person` or `agent`), `person`, `changed_at`. The newest one for a number wins.
- [ ] While `held_by` is `person`, the agents do not answer that number's calls or texts. A kind line is fine:
      "Someone from the office will call you back."
- [ ] When it turns back to `agent`, the agents answer again.

Test: in Conversations, tap "I'll take it" on a caller, then call or text from that number: no agent answers. Tap
"Give back" and try again: the agent answers.

## 4. Short replies, and say it is an AI (ask 35)

Why: other agents send walls of text and do not say they are an AI.

- [ ] Joy, Sarah and Mike open every new conversation with "I'm Pesta's AI assistant".
- [ ] Short replies: one or two sentences, and one question at a time. On the phone and in chat.

Test: call and text each agent once and read the replies.

## 5. No tour without the four facts (ask 37)

Why: other agents book tours without the move-in date or budget, so the tour is wasted.

- [ ] Before Sarah books a tour, she asks for: when they move in, their budget, if they have pets, and which home.
- [ ] Send them on the `showing` event, each only when known: `move_in` (a day like `2027-03-01`), `budget`
      (dollars a month, a number), `pets` (their words). Which home is the event's `property.unit`.
- [ ] Keep the same three on the call's `booking` in `list_calls`, with `unit` for which home:
      `booking: { what, when_text, move_in, budget, pets, unit }`. A client's own Leasing page reads them there.
- [ ] When the office taps "Ask Sarah to find out", an item comes out with `change: "ask_facts"` and
      `missing` (from `move_in`, `budget`, `pets`, `home`). Sarah contacts the visitor before the tour, then sends a
      new `showing` event with the facts.
- [ ] For a client's own office, read the asks at `GET /world/api/console/fact-asks?client=<slug>`: each has
      `call_id` and `missing`. Sarah gets in touch with the person on that call, then keeps the facts on its `booking`.

Test: book a tour with Sarah and leave out the budget. The client's Leasing page, under Tours booked, shows
"1 fact missing" on that tour, and the four facts when it is opened. Until any booking carries a fact, the page says
once that the console does not send them yet.

## 6. Fix a wrong answer in one tap (ask 34)

Why: other agents keep giving a wrong answer even after the office fixed it.

- [ ] On each call in `list_calls`, say which fact sheet line the answer came from:
      `answered_from: { sheet: "Pool and gym", line: "..." }`. Pesta World shows it next to "Joy got this wrong".
- [ ] Read the fixes: `GET /world/api/console/fixes?client=<slug>`, newest first. Each has `right` (what is right),
      `old_fact` (the line it replaces, or empty), `agent`, `fixed_by`, `fixed_at`.
- [ ] Put `right` into that agent's knowledge before the next call (replace `old_fact.line` when there is one). For
      the same thing, the newest fix wins.
- [ ] Pesta World already refuses fixes with codes, passwords or bank or card numbers. Refuse them on your side too.

Test: in Conversations, open a talk, tap "Joy got this wrong", save a fix, then ask Joy the same question.

## 7. Bring a whole portfolio in (ask 31)

Why: setup takes weeks elsewhere. Pesta World already reads a Buildium, AppFolio or Yardi export, matches the
columns and checks every row. Nothing can be saved until the console takes it.

- [ ] A staff only import endpoint for one client. It takes Owners, Properties, Units, Residents, Leases and Vendors
      in pieces of up to 1,000 rows, parents first.
- [ ] Each row keeps its "Old system ID". Sending a row again updates it and never makes a second copy.
- [ ] Every building keeps its landlord.
- [ ] Answer with the console's id for each row, and the refused rows with a plain reason.
- [ ] One import can be taken back out by its import id.
- [ ] Never accept Social Security, bank or card numbers, passwords, or door and gate codes, even if a column for
      them is sent.
- [ ] Read it back through `export_pms`, so client Worlds show their residents, landlords and vendors.

The exact package Pesta World sends is in `docs/console-asks.md` item 31 and `src/lib/world/import/send.ts`.

## When one is done

Tell the Pesta World team which item. We then check it on a real client together and mark it done in
`docs/console-asks.md`.
