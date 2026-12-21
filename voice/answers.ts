// The robot's answers as the voice reads them from the conversation's view (p2's voice engine's `responses`, moved to a
// file of its own so a test reads it without the browser): every assistant message's text, committed or streaming,
// also a message that carries tool calls, whose text is complete ("closed") as soon as a tool call follows it, so it
// is spoken before the tool runs.

import type { AssistantMessage, ConversationView } from "@earendil-works/pi-roam/v1/web";

/** An agent answer; `entry` is its entry's ID once committed (the streaming one has none yet). */
export type Answer = { key: string; text: string; done: boolean; closed: boolean; entry?: number };

/**
 * The conversation's agent answers in the view: committed ones, then the one streaming. `closed`: its text so far is
 * complete, since another part (a tool call, thinking) follows it; its last sentence is read without waiting for the
 * answer to end (a tool call's arguments may stream for many seconds).
 */
export function responses(view: ConversationView): Answer[] {
	const out: Answer[] = [];
	const add = (message: AssistantMessage, done: boolean, entry?: number) => {
		const parts = message.content.filter((part) => part.type === "text");
		const text = parts.map((part) => part.text).join("\n");
		const closed = parts.length > 0 && message.content.at(-1)?.type !== "text";
		out.push({ key: String(message.timestamp), text, done, closed, entry });
	};
	for (const entry of view.entries) {
		const message = entry.model?.[0];
		if (message?.role === "assistant") add(message, true, entry.id);
	}
	const live = view.docs["pi.live"] as { run?: unknown; generation?: { message?: AssistantMessage } } | undefined;
	const partial = live?.generation?.message;
	if (partial?.role === "assistant") add(partial, false);
	return out;
}

