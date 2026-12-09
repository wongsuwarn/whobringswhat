# Vision: Who Brings What

Who Brings What (whobringswhat.app, formerly We Pack Together) is a shared plan for who brings what to a meal, led first by pot-luck dinners. This file is the yardstick for every change: if a change doesn't fit it, it doesn't ship. Changes to this file need Simon's approval (see `.github/CODEOWNERS`).

## Who it's for

- Groups of friends, families and neighbours sharing a meal where everyone brings something. Pot-luck dinners are the lead use.
- Strangers who find it on the web, in the UK and the US. The first goal is about 100 dinners run by new users.
- Hosts who start with just an idea and a venue. Headcount is optional, or can be a maximum.
- Recurring groups with signature dishes and repeat events, such as a monthly supper club or an annual Christmas pot-luck.
- Trips and other group events stay supported because the code already handles them, but they're no longer the headline.

## What it is

- A shared plan for who brings what, co-created by the group rather than run by a leader. Nobody has to edit, but the app invites everyone to, because active co-creation is the most valuable thing people do here.
- Structure emerges as people contribute, so a plan can start as a bare idea.
- Anyone can take the backstop role for whatever's missing.
- Exactly as complicated as the event and no more, with progressive disclosure. A dinner for two never sees group machinery.
- Coverage is descriptive, never prescriptive. It shows the gaps but never ranks people.
- A firm commitment closes a gap and an offer doesn't.
- The plan carries on after the event: wrap it up, repeat the dinner and remember who brought what.

## What it isn't

- A recipe site or a meal-planning service.
- An AI planner. AI may suggest flavours and ingredients tailored to this meal, these people and this venue, never generic recipes. Suggestions appear quietly in the background, with no "I'm stuck" button. People stay in full control, and the group should feel they made the meal together, not that the AI planned it.
- A host's command tool, where one person assigns everything.
- An expense splitter or a social network. RSVPs exist to plan the food, not as a general invitations product.

## Quality bar

- Server-first, and the app works with JavaScript disabled, permanently.
- The trust, privacy and terms pages say only what's true, and they change in the same commit as the feature.
- The database enforces the rules. Every write goes through a database function, and there's no admin mode.
- The copy suits the visitor's country. Wording differs for UK and US visitors, and so do units.
- Every change passes type checks, lint, tests and a build before review.

## What the crewmate may do alone, and what needs Simon

- The crewmate opens pull requests from branches and never pushes to `main`.
- The crewmate may merge its own PRs into `main` when the checks pass, the PR touches no CODEOWNERS-guarded file and the change fits this vision. `main` only reaches the preview; only Simon promotes to production. Anything that started with an outside contributor waits for Simon.
- Only Simon runs migrations, because they need the database password and bots are kept away from database credentials. Only Simon promotes to production or deletes real data. Only Simon changes `AGENTS.md`, `VISION.md` and the other CODEOWNERS-guarded files.
- Changes to the claim or coverage maths, new roles, AI suggestion behaviour, and the legal pages need Simon's sign-off.

## Out of scope for now

- Payments or money moving between guests.
- Native apps. It's a website that works on phones.
- Leaderboards, points or any other gamification.
- Countries beyond the UK and the US.
- Browsing or joining strangers' dinners. Strangers find the app, not each other's plans.
