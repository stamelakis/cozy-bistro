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

Not started. **Approved by Andreas on 9 Dec 2026:** the "done when"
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
