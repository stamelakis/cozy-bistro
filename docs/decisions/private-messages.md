# Private messages and "forgot password" notes are not private. What to do?

Prep for STATUS Next #7 (the choice), written 9 Dec 2026. No product
code was changed for this page. Nothing was sent to live or staging and
nothing was asked of them. Everything marked "tried" was tried on a
throwaway server on this PC (the same server version as live, 2.3.0),
which was removed afterwards.

## The short answer

**Recommended: B.** Keep private messages and the "forgot password"
form, but move what players write into lists on the server that no page
can read, and let the server hand each player only their own messages
(and the notes only to the admin). About 1–2 sessions, server and page.
The way to do it was tried small on this PC and works.

**Until it is fixed:** do not send anything through the game's private
chat that others must not see. In particular: after you reset a
player's password in the admin panel, do NOT tell them the new password
through the game's chat.

## Chosen: B (Andreas, 9 Dec 2026)

**ON STAGING AND LIVE since 12 Dec 2026, 14:57 UTC** (it rode along
with the live publish Andreas ordered that day; the one-time step ran
on both and found the old lists empty: 0 moved, 0 deleted). Not yet
seen by Andreas on screen; his check is in STATUS.md.
**Built and tried on this PC (9 Dec 2026).**
Results: "Built and tried locally" below. **Approved by Andreas on
9 Dec 2026:** the "done when"
line below, the limits on notes as proposed, and "chat only for
logged-in players: yes".

**"Done when" line (approved).** Private messages, "forgot password"
notes and feedback are in server-only lists. `npm run test:server` and
`npm run test:page` pass, with new tests for "who may see a private
message", "who may see notes and feedback" and "the chat window drops
a private message that is not the player's"; each test fails when its
rule is taken out. On a local server with a sender, an addressee, a
third player and a request without login: sender and addressee get the
private message live, the other two get nothing; only the admin can
read notes and feedback, and the admin panel still lists them and a
password reset from a note still works; the three old public lists are
empty after the one-time step; a note over the limit is refused.
`/security-review` leaves no open finding. Then, on staging, Andreas
sees a private chat between two accounts work. Live needs his separate
OK.

**Limits (approved, part of the line):** one open note per account
name, at most 3 notes an hour from one visitor, resolved notes and
resolved feedback deleted after 30 days.

**Chat only for logged-in players (approved: yes, part of the line).**
Today a visitor who never signed up can send chat messages by asking
the server directly (the page shows no chat before a login), and a ban
does not stop a banned player who is logged out. The server now
refuses public and private chat from anyone who is not logged in, with
a test; the local trial shows a request without an account refused.
The "forgot password" form stays open to everyone, as it must.

**Staging.** The look on staging comes with the next staging publish
(local `main` holds other unpublished server changes, Next #1 and #2).
Do not publish to staging for this alone without his OK; until then
the item stops at "built and tried locally" and the staging look goes
under "Waiting on Andreas".

## Built and tried locally (9 Dec 2026)

Commits `2a35567` and the one after it. Nothing was published, pushed
or asked of live or staging. The page's generated bindings in the repo
are unchanged (the page reads the new lists "if the bindings have
them", so `main` still builds against today's server).

**What was built.** Three server-only lists (`private_message`,
`reset_note`, `feedback_note`) and three views: `my_private_messages`
(each logged-in player their own), `admin_reset_notes` and
`admin_feedback` (the admin only). Who may read and write is in
`v2/spacetime/src/message_rules.rs`; the page's rule for the chat
window is `v2/src/game/chatRules.ts`.

**The "done when" line, point by point.**

| Point | Result |
|---|---|
| Tests | `npm run test:server` 108 pass (30 new), `npm run test:page` 153 pass (15 new), `tsc` clean. |
| Each test fails when its rule is taken out | Tried: 14 server rules and 4 page rules taken out one at a time; every one made 1–4 tests fail (list below). |
| Sender and addressee get the private message live | Yes: five live connections that listen the way the page does, and three real browser windows on the real page. |
| Third player and a request without login get nothing | Yes, also the admin and a logged-out page. Asking the server for the lists directly: refused for everyone ("no such table"). |
| Only the admin reads notes and feedback | Yes. A player's page holds 0 notes and 0 feedback, even their own feedback. |
| Admin panel lists them; a reset from a note works | Yes, on the real page: the panel showed 7 notes and the feedback text; "Reset" on a note closed it, the old password stopped working, the new one logged in. |
| The three old public lists empty after the one-time step | Old server: 3 chat rows (1 private), 2 notes, 1 feedback, all readable without login. After the step: notes 0, feedback 0, chat 2 rows, both public. A second run moved nothing. |
| A note over the limit refused | Second note for one name: refused, the page gets "A request for this account is already waiting for the admin. No need to send another." Fourth and fifth note of one visitor in an hour: refused. |
| `/security-review` | No finding at high or medium. Notes below the bar: next list. |
| Staging look by Andreas | Waits for the next staging publish. |

Also seen working: chat without login refused ("Log in to use the
chat"), also for a request with no key at all; a private message to a
player who is logged out refused ("That player is not logged in right
now"); a message to oneself is not stored; a Greek note is cut at 500
letters, not in the middle of one; after a log out the page's private
messages are taken away; an account that logs in on another browser
leaves nothing readable on the old one; a new note is accepted once
the admin answered or dismissed the old one.

**Rules taken out, and the tests that caught each.** Server: anyone
sees a private message (3), seen without login (2), anyone sees notes
and feedback (2), any logged-in account sees them (2), chat without
login (2), banned account chats (2), no speed limit (2), message to
oneself (1), message to a key nobody is logged in on (2), no limit per
visitor (3), second open note for a name (3), a note for a name no
account has (3), resolved notes never
deleted (2), a note counts against its visitor for ever (2). Page: the
window keeps every private message (3), a private channel is
everybody's (4), a stranger is taken for one of the two (4), the sender
is not checked (1).

**Added beyond the plan.**
- A "Dismiss" button on a note in the admin panel
  (`admin_dismiss_reset_note`). With one open note per name, a junk
  note would otherwise keep the player's real one out until a reset.
- The speed limit on chat counts public and private messages together.
- A private message needs an addressee who is logged in.
- Old notes and feedback are MOVED into the new lists by the one-time
  step, not deleted; only old private chat rows are deleted.

**Limits, said plainly.**
- "3 notes an hour from one visitor" counts per browser key. A script
  can take a new key for every request, so it stops a person, not a
  script. Since the rule below ("only for a name that has an account")
  a script can at most leave ONE open note for each real account name,
  never more.
- A player who forgot their account NAME can no longer send a note
  (the form used to say "best guess"). They reach the admin another
  way: Discord, or the feedback form.
- The feedback form still takes texts without a login (unchanged).
- Below the bar in the security review: the two refusal texts tell a
  caller that a name has an open note, and that a key is not logged
  in. Both facts are in the public account list anyway.
- `chat_message` stays in use for PUBLIC chat. It is "empty of private
  messages", not empty.

**A note only for a name that has an account: yes (Andreas, 9 Dec
2026). Built and tried on this PC the same day.** The server answers
"No account with that name. Check the spelling and try again." and
stores nothing (`NoteRefusal::NoSuchAccount` in `message_rules.rs`).
The form no longer invites a guess: "Enter your username exactly".
Tried: 3 new tests, all 3 fail with the rule taken out; on a local
server a made-up name, a name with a typo and ten made-up names from
ten new keys were refused, the real name (in capitals, with spaces
around it) was accepted, and one note was stored; on the real page
the form showed the refusal. What was put to him:
- *Before:* the form took a note for any name typed,
  also one no account has. A person is held to 3 notes an hour. A
  script is not (it takes a new key each time), so it could fill your
  admin list with notes for made-up names. You would see junk rows and
  press "Dismiss" on each; no player's data is at risk.
- *Yes:* the server refuses a note for a name without an account, with
  "No account by that name". Together with "one open note per name",
  the list can never hold more open notes than there are accounts. A
  player who mistypes their name is told at once instead of waiting
  for an answer that never comes. It gives nothing away: account names
  are public already. Small (one rule with a test, one line in the
  reducer), can be undone any time.
- *No:* nothing changes; junk is possible but harmless.
- **Recommended: yes.** It rides along with the publish.

**Not tried.**
- An old page (bindings from before) against the new server. Expect it
  to break until the page update, like every schema change: publish
  the server and push the page back to back.
- The 30-day deletion on a running server. The rule is tested, and
  the tick that applies it was seen doing its other job: a private
  message was gone from the server 5 minutes after it was sent.
- Many players online at once.
- The first on-screen run stopped before the chat step: one page was
  not ready when asked. Why was not found (tests were running on the
  PC at the same time); the second run, alone, went through.

**Publish order (for Next #2 or the next staging publish).**
1. Publish the server module.
2. Once, by hand: `spacetime call --server <server> <database>
   bootstrap_private_lists`, then read the server log line "moved N
   note(s) and N feedback text(s) … deleted N old private message(s)".
3. `spacetime generate`, build the page, push. Steps 1–3 back to back.
4. Afterwards the "may be missing" casts in `SpacetimeClient.ts`
   (`ServerViews`, `adminDismissResetNote`) can go.

## What is true today

### Private chat messages

- All chat, the public channel and the private ones, sits in one list
  on the server (`chat_message`, `v2/spacetime/src/tables.rs:1068`). It
  is marked `public`, and the page asks for every public list when it
  opens. So every open page receives every private message: the full
  text, who sent it, and the pair it is between.
- **Tried:** visitor A sent B the private message "bob, my phone is
  69xxxxxxxx". A request with no login and no account at all, not even
  through the game, got the whole row back: the text, A's key and both
  keys of the pair. The keys turn into player names with the account
  list, which is public too.
- **It is worse than "received": the chat window shows them.** When a
  private message arrives that the player has no tab for, the chat
  window opens a tab for it. It never checks that the player is one of
  the two (`onIncoming`, `v2/src/ui/ChatPanel.ts:382`). **Tried** with
  the real chat-window code and a stand-in for the server: Alice writes
  to Bob, and Carol's chat gets a new tab "@alice" with an unread mark
  and Alice's message in it. If Carol answers there, her answer goes to
  Alice.
  This needs three players online at once, which is why nobody saw it:
  live has two accounts. The passwords page said "the page shows each
  player only their own"; that was wrong.
- What softens it: the server deletes chat messages about 1–6 minutes
  after they were sent (kept 60 seconds, cleaned every 5 minutes), and
  no page keeps a history. So only those who are connected at that
  moment, or ask within those minutes, get a message.
- Whether anyone has sent a private message on live is not known (live
  was not asked).

### "Forgot password" notes

- The login window's "forgot password" form asks for the account name
  and a free text: "Tell us anything that might help confirm it's you"
  and promises "the admin will get back to you". It has no field for
  HOW to reach the player, so a player who wants an answer has to write
  an e-mail address or a phone number into the text.
- The notes go into a public list (`password_reset_request`,
  `tables.rs:146`): account name, the text (up to 500 characters),
  pending or resolved, the time. Only the admin panel shows them, but
  every page receives them.
- **Tried:** a visitor who was not logged in filed a note with an
  e-mail address in it. A request with no login at all read it back,
  word for word.
- **Notes are never deleted.** A resolved note leaves the admin panel
  but stays in the public list for good. There is no code that removes
  one.
- **There is no limit.** **Tried:** 40 notes in a row from one visitor,
  all 40 accepted. Anyone could fill your admin panel, and the
  database, with junk. (The database's disk has a hard cap, so the game
  would stop, not the server.)
- How many notes live holds is not known (live was not asked).

### A third list of the same kind: the feedback inbox

"💬 Report / suggest" in the game writes to a list `feedback`
(`tables.rs:1000`), also public: account name, kind, the text. Players
write these for you, and every page receives them. Seen in the code,
not tried. Options B and C below cover it the same way as the notes.

## The options

### A. Hide it on the page (small, does not really fix it)

**What it is.** Page only. The chat window ignores private messages
that are not the player's own. The "forgot password" form loses its
free-text box and says instead how to reach you (for example on
Discord).

**For players.** The stray chat tabs never appear. Forgetting a
password means writing to you outside the game.

**Cost.** Under one session. No server change, no disconnect; it goes
out with the next page update.

**Risk.** Almost none in the code. The real risk is the false comfort:
the private messages still travel to every browser, and anyone who
knows how can still read them with one command, without playing. The
game would keep calling "private" something that is not. Old notes stay
readable.

**Can it be undone?** Yes.

### B. Make them really private (recommended)

**What it is.** Server and page.
- Private messages move to a new list that is NOT public. The server
  offers each connected player a "view": a window onto that list that
  shows only the messages they sent or received. The public channel
  stays as it is.
- "Forgot password" notes and the feedback inbox move to non-public
  lists too, with a view that shows them only to the admin.
- A limit on notes (for example one open note per account name and a
  pause per visitor), and resolved notes get deleted after a while.
- A one-time step after the publish empties the three old public
  lists. The old lists themselves stay, empty: SpacetimeDB cannot
  remove a list automatically.
- The chat-window mistake (tabs for other people's messages) is fixed
  on the way.

**For players.** Nothing looks different. Private chat, the form and
the feedback button work as before; your admin panel looks the same.
One disconnect at the publish, as with every server update; whoever is
online then must reload.

**Cost.** About 1–2 sessions. It touches what players write, so it
gets the full evidence: the rule "who may see this message" as a tested
function, a trial on a local server with three players, and
`/security-review`. The page needs its server description regenerated,
so server and page go live back to back (the usual order).

**Risk.** Views are new to this project, which is the main unknown. So
the core was tried small on this PC, with our library (1.12.0) on our
server version (2.3.0):
- a non-public list of messages and a view "my messages": the sender
  and the addressee each got the message, a third player got nothing,
  a request without login got nothing, and nobody could read the list
  itself ("no such table … may be marked private");
- a test page that listens exactly the way the game's page does
  (`subscribeToAllTables`) received a new message live when it was the
  addressee, and nothing when it was a third player.
Not tried: the admin-only view for notes and feedback (same tool, one
more check), and how the game's real page behaves in the minutes
between the server publish and the page update.
SpacetimeDB's documentation notes that a per-player view is worked out
separately for every connected player. At our size that is nothing;
with hundreds online it is something to measure.

**Can it be undone?** Yes. The old lists are still there; the server
can be pointed back at them.

**What stays as it is.** You, as owner of the server, can still read
private messages with a server command, as on any chat service. No
player and no outsider can. Messages are still deleted after about a
minute.

### C. Take the two features out

**What it is.** Private chat is removed: no "private message" button,
and the server refuses to store one. The "forgot password" form (and,
if you want, the feedback form) is replaced by a line on how to reach
you outside the game; the server refuses new notes, and a one-time
step empties the old lists.

**For players.** Only the public channel is left for talking. With two
accounts nobody misses private chat today; in a game with friends and
visits it would be missed later.

**Cost.** Under one session, server and page, small.

**Risk.** Low. It closes the hole completely, because nothing private
is stored any more. The feedback inbox is your only way to hear from
players inside the game; taking that out too would cost you reports.

**Can it be undone?** Yes, the code comes back from git. Coming back
to private chat later means building B then.

### Rejected

- **Leave it.** Players are told "private", and a third player gets
  the message on screen.
- **Row filters** (SpacetimeDB's older tool for "each player sees only
  their rows"): marked unstable and "not enforced" in our library, and
  views replace them.
- **Scrambling messages on the page** so the server only passes on
  unreadable text: much larger, and every player would need a key that
  survives a new device.

## Recommendation

**B.** It is the only one that makes "private" true and keeps the
features, it is of modest size, and its main unknown was tried and
works. A is cheaper but leaves everything readable by anyone who asks
the server directly. C is the honest cheap choice if you would rather
not spend the sessions now: just as safe, one feature fewer.

Timing: B changes the server, so it means one more disconnect, or it
shares the publish of Next #2 if it is built and tried before that.
Being late for Next #2 is no reason to hurry B; the warning at the top
of this page covers the time until then.

Whichever letter: the chat-window mistake gets fixed with it.

## Seen on the way

- **Chat needs no account.** A visitor who never signed up can send
  public and private chat messages and "forgot password" notes (tried:
  visitor A above had no account). A ban is checked through the
  account, so a banned player who is logged out can still chat (read
  in `enforce_sender_rules`, `v2/spacetime/src/reducers/chat.rs:159`,
  not tried). Small to close; could ride along with B or C.
- **61 lists are public.** This page looked at three. Others that may
  hold things players would not expect everyone to get (friend
  requests, guestbook entries, whole saved games) were not looked at.
  A look through all of them would be its own prep item.

## Not checked

- Nothing was asked of live or staging: not whether private messages
  were ever sent there, not how many notes or feedback messages exist.
- The stray chat tab was shown with the real chat-window code and a
  stand-in for the server, not with three browsers on a running game.
- The admin-only view (B) and the minutes between server publish and
  page update (B).
- How a per-player view behaves with many players online.

## For whoever builds B

- Library facts, checked on this PC: `#[view]` and `ViewContext` are in
  `spacetimedb` 1.12.0 WITHOUT the `unstable` feature
  (`spacetimedb-1.12.0/src/lib.rs:753-872`); a module with a view
  publishes to the 2.3.0 host; `spacetime generate` (CLI 2.3.0) writes
  the view as a table (`conn.db.my_private_messages`, with `onInsert`),
  the private table does not appear in the bindings at all;
  `subscribeToAllTables()` includes the view and it updates live.
- The spike that worked:
  ```rust
  #[table(name = private_message)]            // no `public`
  pub struct PrivateMessage {
      #[primary_key] #[auto_inc] pub id: u64,
      #[index(btree)] pub sender: Identity,
      #[index(btree)] pub recipient: Identity,
      pub text: String,
      pub sent_at: Timestamp,
  }
  #[view(name = my_private_messages, public)]
  fn my_private_messages(ctx: &ViewContext) -> Vec<PrivateMessage> {
      let mut out: Vec<_> =
          ctx.db.private_message().sender().filter(ctx.sender).collect();
      out.extend(ctx.db.private_message().recipient().filter(ctx.sender));
      out
  }
  ```
  A view reads only through indexes (no whole-list scan) and a
  duplicated primary key in its result fails the transaction: keep
  refusing a message to oneself, or the two halves overlap.
  https://spacetimedb.com/docs/functions/views
- Admin-only views (`reset_note`, feedback): look the caller up with
  `auth_record().identity().filter(ctx.sender)`, return nothing unless
  `is_admin`, then read by an indexed `status` column. The view then
  depends on the account list, so it re-runs when accounts change.
- Adding tables and views is an automatic migration; leave the old
  public tables in place and empty them with a hand-called, idempotent
  bootstrap reducer (not SQL: project gotcha). Changing an old table to
  private is allowed but "may break clients"; not needed here.
- `chat_cleanup` must cover the new message list as well; give the
  note list its own keep rule. `send_chat_private` keeps its name and
  arguments, so the page's call does not change; `pm_channel_for` is
  then only the page's name for a tab.
- Page: `listChatMessages` / `onChatMessage` take private messages
  from the view; `ChatPanel.onIncoming` must drop a `pm:` message whose
  pair does not contain `getMyHex()` (a test for that rule). The admin
  panel's `listResetRequests` and `listFeedback` read the views. New
  bindings: page code in the "may be missing" style first (CLAUDE.md,
  Decisions), bindings to `main` only after the server is published.
- Other clients never receive a reducer's arguments (2.x): "The server
  does not broadcast reducer argument data to other clients"
  (https://spacetimedb.com/docs/upgrade). So the text of a private
  message, and a password at login, travel only to the server.
- Evidence: `npm run test:server`, `npm run test:page`; local server
  with three connections (sender, addressee, third) plus one without a
  token, for messages, notes and feedback; `/security-review`.
