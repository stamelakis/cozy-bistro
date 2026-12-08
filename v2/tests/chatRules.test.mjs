// Tests of the chat window's rules: which arrived message is this player's,
// and what the window does with it (store it, open a tab, or drop it).
// Run: `npm run test:page` in v2/.
//
// The hole these close (found 9 Dec 2026, docs/decisions/private-messages.md):
// the chat window opened a tab for ANY private message that arrived. With
// three players online, Carol got a tab "@alice" holding what Alice wrote
// to Bob, and an answer typed there went to Alice.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  pmChannelFor, pmPair, pmOtherParty, chatChannelIsMine, incomingChatStep,
} from "../src/game/chatRules.ts";

// Three players' keys, as the server writes them (hex).
const ALICE = "c200aa11";
const BOB = "c200bb22";
const CAROL = "c200cc33";
const ALICE_BOB = pmChannelFor(ALICE, BOB);

// ---- The name of a private conversation ------------------------------------

test("both sides file one conversation under the same name", () => {
  assert.equal(pmChannelFor(ALICE, BOB), pmChannelFor(BOB, ALICE));
  assert.equal(ALICE_BOB, `pm:${ALICE}|${BOB}`);
  // Upper or lower case, same conversation.
  assert.equal(pmChannelFor(ALICE.toUpperCase(), BOB), ALICE_BOB);
});

test("a channel name gives back its two players", () => {
  assert.deepEqual(pmPair(ALICE_BOB), [ALICE, BOB]);
  assert.equal(pmPair("global"), null);
  assert.equal(pmPair("pm:onlyone"), null);
  assert.equal(pmPair(`pm:${ALICE}|${ALICE}`), null, "nobody has a conversation with themselves");
  assert.equal(pmPair(`pm:${ALICE}|${BOB}|${CAROL}`), null);
  assert.equal(pmPair("pm:|"), null);
});

test("the other player of a conversation, and nobody for a stranger", () => {
  assert.equal(pmOtherParty(ALICE_BOB, ALICE), BOB);
  assert.equal(pmOtherParty(ALICE_BOB, BOB), ALICE);
  assert.equal(pmOtherParty(ALICE_BOB, CAROL), null);
  assert.equal(pmOtherParty(ALICE_BOB, ""), null, "the player's own key is not known yet");
  assert.equal(pmOtherParty("global", ALICE), null);
});

// ---- Whose message is it? ---------------------------------------------------

test("the public channel is everybody's", () => {
  for (const me of [ALICE, BOB, CAROL, ""]) {
    assert.equal(chatChannelIsMine("global", me), true);
  }
});

test("a private channel belongs to its two players only", () => {
  assert.equal(chatChannelIsMine(ALICE_BOB, ALICE), true);
  assert.equal(chatChannelIsMine(ALICE_BOB, BOB), true);
  assert.equal(chatChannelIsMine(ALICE_BOB, CAROL), false);
  assert.equal(chatChannelIsMine(ALICE_BOB, ""), false);
});

test("a channel of an unknown kind is nobody's", () => {
  assert.equal(chatChannelIsMine("staff", ALICE), false);
  assert.equal(chatChannelIsMine("", ALICE), false);
  assert.equal(chatChannelIsMine(`pm:${ALICE}`, ALICE), false);
});

// ---- What the chat window does with an arrived message ---------------------

test("the chat window drops a private message that is not the player's", () => {
  // Alice writes to Bob; the row reaches Carol's page (as it did before the
  // server kept private messages to itself).
  const step = incomingChatStep({ channel: ALICE_BOB, senderHex: ALICE }, CAROL, false);
  assert.deepEqual(step, { kind: "drop" });
  // Bob's answer on the same channel: dropped too.
  assert.deepEqual(incomingChatStep({ channel: ALICE_BOB, senderHex: BOB }, CAROL, false), { kind: "drop" });
});

test("it stays dropped whatever Carol's window already holds", () => {
  // Even if a tab by that name existed, nothing is stored in it.
  assert.deepEqual(incomingChatStep({ channel: ALICE_BOB, senderHex: ALICE }, CAROL, true), { kind: "drop" });
});

test("a page that does not know its own key yet drops every private message", () => {
  assert.deepEqual(incomingChatStep({ channel: ALICE_BOB, senderHex: ALICE }, "", false), { kind: "drop" });
});

test("the addressee keeps it and gets a tab with the sender", () => {
  assert.deepEqual(
    incomingChatStep({ channel: ALICE_BOB, senderHex: ALICE }, BOB, false),
    { kind: "keep", openTabWith: ALICE },
  );
});

test("the sender keeps their own message; a tab opens with the ADDRESSEE", () => {
  assert.deepEqual(
    incomingChatStep({ channel: ALICE_BOB, senderHex: ALICE }, ALICE, false),
    { kind: "keep", openTabWith: BOB },
  );
});

test("with the tab already open, no second one", () => {
  assert.deepEqual(
    incomingChatStep({ channel: ALICE_BOB, senderHex: ALICE }, BOB, true),
    { kind: "keep", openTabWith: null },
  );
});

test("a private message that claims a sender outside its two players is dropped", () => {
  // The channel says Alice and Bob, the row says Carol wrote it.
  assert.deepEqual(incomingChatStep({ channel: ALICE_BOB, senderHex: CAROL }, BOB, false), { kind: "drop" });
});

test("public chat is kept by everybody and opens no tab", () => {
  for (const me of [ALICE, BOB, CAROL]) {
    assert.deepEqual(
      incomingChatStep({ channel: "global", senderHex: ALICE }, me, true),
      { kind: "keep", openTabWith: null },
    );
  }
});

test("keys compare without regard to upper and lower case", () => {
  assert.deepEqual(
    incomingChatStep({ channel: ALICE_BOB, senderHex: ALICE.toUpperCase() }, BOB.toUpperCase(), false),
    { kind: "keep", openTabWith: ALICE },
  );
});
