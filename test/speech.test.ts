// What the robot says out loud: the text of a message that carries a tool call is an answer to speak, complete
// ("closed") as soon as the tool call follows it, so its sentence is queued while the tool call still streams, before
// any tool result exists; a committed message with text and a tool call is spoken too, not only a final answer.
import assert from "node:assert/strict";
import { it } from "node:test";
import type { ConversationView } from "@earendil-works/pi-roam/v1/web";
import { responses } from "../voice/answers.ts";
import { SpeechChunker } from "../voice/speech-text.ts";

/** A view whose live generation is `content` (no entries yet: the tool hasn't run). */
function streaming(content: unknown[]): ConversationView {
	return {
		conversation: {},
		entries: [],
		docs: { "pi.live": { run: {}, generation: { attempt: 1, message: { role: "assistant", content, timestamp: 7 } } } },
	} as unknown as ConversationView;
}

const SAID = "Ich mache die Sterne schneller!";
const CALL = { type: "toolCall", id: "c1", name: "codemode", arguments: {} };

it("queues the sentence of a message with a tool call while the call streams, before the tool's result", () => {
	const [answer] = responses(streaming([{ type: "text", text: SAID }, CALL]));
	assert.deepEqual([answer?.text, answer?.closed, answer?.done], [SAID, true, false]);
	assert.deepEqual(new SpeechChunker().push(answer!.text, answer!.done || answer!.closed), [SAID]);
});

it("waits for the end of a sentence still streaming without a tool call", () => {
	const [answer] = responses(streaming([{ type: "text", text: "Ich mache die" }]));
	assert.equal(answer?.closed, false);
	assert.deepEqual(new SpeechChunker().push(answer!.text, answer!.done || answer!.closed), []);
});

it("speaks a committed message with text and a tool call, not only the final answer", () => {
	const view = {
		conversation: {},
		entries: [
			{ id: 1, model: [{ role: "assistant", content: [{ type: "text", text: SAID }, CALL], timestamp: 5 }] },
			{ id: 2, model: [{ role: "toolResult", toolCallId: "c1", content: [], timestamp: 6 }] },
			{ id: 3, model: [{ role: "assistant", content: [{ type: "text", text: "Fertig!" }], timestamp: 8 }] },
		],
		docs: {},
	} as unknown as ConversationView;
	assert.deepEqual(
		responses(view).map(({ text, done }) => ({ text, done })),
		[
			{ text: SAID, done: true },
			{ text: "Fertig!", done: true },
		],
	);
});
