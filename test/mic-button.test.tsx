// The child's microphone button (`kid-view.tsx`): off, no sound leaves the page and the robot says so; on, it does
// again. The robot is a snapshot of a held object of the lab's (`SpeechAttempts`) with the one call the screen makes;
// the microphone and the voice room are stand-ins.
import assert from "node:assert/strict";
import { it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { useHeld } from "@earendil-works/pi-roam/v1/web";
import { useMemo } from "react";
import { SpeechAttempts } from "../contract.ts";
import { KidView } from "../kid-view.tsx";
import type { Play, RobotHeld } from "../robot-held.ts";

const ROOM = "/mic-button-room";

/** The robot as the screen reads it: no games, no session yet. */
const HELD = {
	data: { settings: { language: "en" }, games: { rows: [], moreAfter: false }, session: null, showing: null },
} as unknown as RobotHeld;

function Screen() {
	const hold = useHeld(SpeechAttempts, {}, []);
	const plain = hold.kind === "ready" ? hold.held.plain : undefined;
	// The screen asks this robot for its room's address only; the rest of Play is never reached.
	const play = useMemo(() => plain && ({ ...plain, voiceUrl: async () => ({ url: ROOM }) } as unknown as Play), [plain]);
	return play === undefined ? null : <KidView held={HELD} play={play} />;
}

// Mario, 2026-12-25: a boy talks while he plays, and the robot takes it as said to it.
it("sends no sound while the microphone is off, and sends it again once it is on", async () => {
	const speak = standInMicrophone();
	const sent = standInRoom();
	const page = await componentPage({ as: "participant" });
	page.render(<Screen />);
	await page.screen.findByText("I'm listening");
	const mic = page.screen.getByRole("button", { name: "Microphone" });
	speak();
	assert.equal(sent.frames, 1, "sound sent while the microphone is on");
	await page.user.click(mic);
	await page.screen.findByText("My microphone is off");
	assert.equal(mic.getAttribute("aria-pressed"), "false");
	speak();
	assert.equal(sent.frames, 1, "no sound sent while it is off");
	await page.user.click(mic);
	await page.screen.findByText("I'm listening");
	assert.equal(mic.getAttribute("aria-pressed"), "true");
	speak();
	assert.equal(sent.frames, 2, "sound sent again");
	page.render(null);
});

/** A microphone the case speaks into: each call of what it answers is one frame of sound. */
function standInMicrophone(): () => void {
	type Processor = { onaudioprocess: ((event: unknown) => void) | null };
	let microphone: Processor | undefined;
	const track = { stop: () => {}, applyConstraints: async () => {}, getSettings: () => ({}) };
	const node = { connect: () => {}, disconnect: () => {} };
	Object.defineProperty(navigator, "mediaDevices", {
		value: {
			getUserMedia: async () => ({ getAudioTracks: () => [track], getTracks: () => [track] }),
			enumerateDevices: async () => [],
			addEventListener: () => {},
			removeEventListener: () => {},
		},
	});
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
				const processor = { ...node, onaudioprocess: null };
				microphone = processor;
				return processor;
			}
			async resume() {}
			async close() {}
		},
	});
	const samples = new Float32Array(1024).fill(0.1);
	return () => microphone?.onaudioprocess?.({ inputBuffer: { sampleRate: 48_000, getChannelData: () => samples } });
}

/** The voice room (`ROOM`): opens, answers nothing, counts the sound frames sent to it. Other sockets are real. */
function standInRoom(): { frames: number } {
	const sent = { frames: 0 };
	const Real = WebSocket;
	class Room {
		readyState: number = Real.CONNECTING;
		onopen: (() => void) | null = null;
		constructor() {
			setTimeout(() => {
				this.readyState = Real.OPEN;
				this.onopen?.();
			});
		}
		send(data: unknown) {
			if (typeof data !== "string") sent.frames++;
		}
		close() {}
	}
	globalThis.WebSocket = new Proxy(Real, {
		construct: (target, args: [string | URL, (string | string[])?]) =>
			String(args[0]).endsWith(ROOM) ? new Room() : new target(...args),
	});
	return sent;
}
