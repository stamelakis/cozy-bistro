// Chat on the page: which incoming message belongs to this player, and
// what the chat window does with it. THE RULES, with no page in them
// (tests: v2/tests/chatRules.test.mjs, `npm run test:page`).
//
// Background (found 2026-12-09, docs/decisions/private-messages.md): the
// chat window opened a tab for ANY private message that arrived, and never
// checked that the player was one of the two. With three players online,
// Carol got a tab "@alice" with what Alice wrote to Bob.
//
// The server now sends a private message only to its sender and its
// addressee (spacetime/src/message_rules.rs). The page keeps the same rule
// on its side: a private message that is not this player's is DROPPED,
// whatever sent it. It matters while a page meets an older server, and it
// is the second lock if the first one is ever opened by mistake.
//
// Keep this file plain (no imports, no classes): the tests load it as is.

/** A chat message as the server client hands it to the chat window. */
export interface IncomingChat {
  /** "global", or "pm:<hexA>|<hexB>" for a private conversation. */
  channel: string;
  /** The sender's key, hex. */
  senderHex: string;
}

export const GLOBAL_CHANNEL = "global";
const PM_PREFIX = "pm:";

/** The page's name for the conversation between two keys: the same
 *  whichever of the two asks, so both sides file it under one tab. */
export function pmChannelFor(meHex: string, otherHex: string): string {
  const me = meHex.toLowerCase();
  const other = otherHex.toLowerCase();
  const [a, b] = me <= other ? [me, other] : [other, me];
  return `${PM_PREFIX}${a}|${b}`;
}

/** The two keys of a private channel, lowercased; null when the name is
 *  not a private channel of two different keys. */
export function pmPair(channel: string): [string, string] | null {
  if (!channel.startsWith(PM_PREFIX)) return null;
  const parts = channel.slice(PM_PREFIX.length).split("|");
  if (parts.length !== 2) return null;
  const a = parts[0].toLowerCase();
  const b = parts[1].toLowerCase();
  if (!a || !b || a === b) return null;
  return [a, b];
}

/** The other player of a private channel, seen from `myHex`. Null when the
 *  channel is not one of this player's (or `myHex` is not known yet). */
export function pmOtherParty(channel: string, myHex: string): string | null {
  const pair = pmPair(channel);
  const me = myHex.toLowerCase();
  if (!pair || !me) return null;
  if (pair[0] === me) return pair[1];
  if (pair[1] === me) return pair[0];
  return null;
}

/** Is a message on this channel for this player? The public channel is
 *  for everybody; a private one only for its two players; anything else
 *  (an unknown kind of channel) for nobody. */
export function chatChannelIsMine(channel: string, myHex: string): boolean {
  if (channel === GLOBAL_CHANNEL) return true;
  return pmOtherParty(channel, myHex) !== null;
}

/** What the chat window does with a message that just arrived. */
export type IncomingChatStep =
  /** Not this player's: not stored, no tab, no unread mark. */
  | { kind: "drop" }
  /** Stored in the channel's log. `openTabWith` is the other player's key
   *  when the channel is a private one with no tab yet, else null. */
  | { kind: "keep"; openTabWith: string | null };

export function incomingChatStep(
  msg: IncomingChat,
  myHex: string,
  hasTab: boolean,
): IncomingChatStep {
  if (!chatChannelIsMine(msg.channel, myHex)) return { kind: "drop" };
  // A private message must also come FROM one of the two. (The server
  // cannot send anything else; a row that says otherwise is not trusted.)
  const other = pmOtherParty(msg.channel, myHex);
  if (other !== null) {
    const from = msg.senderHex.toLowerCase();
    if (from !== other && from !== myHex.toLowerCase()) return { kind: "drop" };
  }
  return { kind: "keep", openTabWith: other !== null && !hasTab ? other : null };
}
