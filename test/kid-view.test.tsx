// The child's screen on page stand-ins (`kid-view.tsx`): a game picked while the last pick is still out goes too (the
// picks overlap, as each tap did before), in the order picked; the robot shows the latest one asked (its `show`,
// `server.ts`). The voice room's address keeps the robot held while it is out, past the screen's end. The robot here is
// a snapshot of a held stand-in object (`SpeechAttempts`, the lab's own) with the calls a case answers. Run with
// `node --conditions=source --import @earendil-works/pi-roam/v1/testing/page --test test/kid-view.test.tsx`.
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { useHeld } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { useMemo } from "react";
import { type GameId, SpeechAttempts } from "../contract.ts";
import { KidView } from "../kid-view.tsx";
import type { Play, RobotHeld } from "../robot-held.ts";
import { PLACES_TREE, pastLinger, released } from "./past-linger.tsx";

let page: PageStandIns | undefined;
afterEach(() => page?.close(context));

/** The robot as the screen reads it: two games, none shown, no session yet. */
const HELD = {
	data: {
		settings: {},
		games: { rows: [{ game: "a", title: "A" }, { game: "b", title: "B" }], moreAfter: false },
		session: null,
		showing: null,
	},
} as unknown as RobotHeld;

/** The screen over a robot answering `calls`: a snapshot of the held object with them (one object per case). */
function Screen({ calls }: { readonly calls: Partial<Pick<Play, "show" | "voiceUrl">> }) {
	const hold = useHeld(SpeechAttempts, {}, []);
	const plain = hold.kind === "ready" ? hold.held.plain : undefined;
	// The screen calls only what a case answers; the rest of Play is never reached here.
	const play = useMemo(() => plain && ({ ...plain, ...calls } as unknown as Play), [plain, calls]);
	return play === undefined ? null : <KidView held={HELD} play={play} />;
}

/** A page serving the lab's staging object, whose snapshot the screen's robot is, over the places `pastLinger` holds. */
async function opened(): Promise<PageStandIns> {
	const opening = await pageStandIns(
		{
			builtIns: ["things"],
			tree: PLACES_TREE,
			serve: [
				{
					serve: (host) =>
						host.serve(SpeechAttempts, () => ({ stage: async () => ({ attempt: "a" }) }), {
							admit: () => constant(allow({})),
						}),
				},
			],
		},
		context,
	);
	// jsdom draws no canvas: the screen's robot face asks for one.
	Object.assign(window.HTMLCanvasElement.prototype, { getContext: () => null });
	return opening;
}

describe("the child's screen", () => {
	// Astra and b1793, milestone 5: a second pick while the first was out was refused as busy and dropped.
	it("sends a game picked while the last pick is still out, in the order picked", async () => {
		page = await opened();
		standInAudio();
		const first = Promise.withResolvers<null>();
		const asked: (GameId | null)[] = [];
		const show: Play["show"] = async ({ game }) => {
			asked.push(game);
			if (game === "a") await first.promise;
			return null;
		};
		// The voice starts with the screen: its room's address stays out, the voice waiting for it.
		const voiceUrl: Play["voiceUrl"] = () => new Promise(() => {});
		page.render(<Screen calls={{ show, voiceUrl }} />);
		await page.user.click(await page.screen.findByText("A"));
		await page.user.click(await page.screen.findByText("B"));
		const sent = [...asked];
		first.resolve(null);
		assert.deepEqual(sent, ["a", "b"], "the second pick went while the first was out");
		assert.deepEqual(page.errors, []);
	});

	// Astra and b1793, milestone 5: the room's address went through the conversation's action (none before the session
	// was known), so the robot could be let go with the address still out.
	it("keeps the robot held while its voice room's address is out, past the screen's end", async () => {
		page = await opened();
		standInAudio();
		const address = Promise.withResolvers<{ url: string }>();
		let asked = 0;
		const calls = {
			voiceUrl: () => {
				asked++;
				return address.promise;
			},
		};
		page.render(<Screen calls={calls} />);
		// The voice starts with the screen, no tap: the microphone opens, then the room's address is asked.
		await waitFor(() => assert.ok(asked >= 1, "the room's address asked"));
		// The screen gone (the voice stopped), then more places let go than may linger: a robot nothing kept would be
		// released now.
		await pastLinger(page);
		assert.equal(released(page, SpeechAttempts.name), false, "the robot held while its room's address is out");
		address.resolve({ url: "/room" });
		assert.deepEqual(page.errors, []);
	});

	it("gives each robot a deterministic accent and subtle face proportions", async () => {
		page = await opened();
		standInAudio();
		const voiceUrl: Play["voiceUrl"] = () => new Promise(() => {});
		page.render(<Screen calls={{ voiceUrl }} />);
		const face = await waitFor(() => {
			const el = document.querySelector<HTMLElement>("[data-face]");
			assert.ok(el);
			return el;
		});
		assert.ok(face.getAttribute("data-accent"), "accent assigned");
		assert.ok(face.style.getPropertyValue("--face-r"), "face radius assigned");
		assert.ok(face.style.getPropertyValue("--eye-w"), "eye width assigned");
		assert.deepEqual(page.errors, []);
	});
});

/**
 * A microphone and an audio context that do nothing, for the voice's start (jsdom has neither): the stream's track,
 * the context's source and processor are inert, the context runs.
 */
function standInAudio(): void {
	const track = { stop: () => {}, applyConstraints: async () => {}, getSettings: () => ({}) };
	const stream = { getAudioTracks: () => [track], getTracks: () => [track] };
	Object.defineProperty(navigator, "mediaDevices", {
		configurable: true,
		value: {
			getUserMedia: async () => stream,
			enumerateDevices: async () => [],
			addEventListener: () => {},
			removeEventListener: () => {},
		},
	});
	const node = { connect: () => {}, disconnect: () => {} };
	Object.assign(globalThis, {
		AudioContext: class {
			state = "running";
			sampleRate = 48_000;
			destination = {};
			onstatechange = null;
			createMediaStreamSource() {
				return node;
			}
			createScriptProcessor() {
				return { ...node, onaudioprocess: null };
			}
			async resume() {}
			async close() {}
		},
	});
}
