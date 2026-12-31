// The child's microphone button (`kid-view.tsx`): off, no sound leaves the page and the robot says so; on, it does
// again. While the robot has no voice, its face and games alone: no word of it, the microphone never asked for; it
// listens by itself once it has one. The robot is a snapshot of a held object of Pi's (`MyMarks`) with the calls the screen makes;
// the microphone and the voice room are stand-ins.
import assert from "node:assert/strict";
import { it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { MyMarks } from "@earendil-works/pi-roam/v1";
import { useHeld } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { useMemo } from "react";
import { KidView } from "../kid-view.tsx";
import type { VoiceState } from "../contract.ts";
import type { Play, RobotHeld } from "../robot-held.ts";
import { ROOM, standInMicrophone, standInRoom } from "./stand-in-audio.ts";

/** The robot as the screen reads it: no games, no session yet. */
const HELD = {
	data: { settings: { language: "en", robot: "Robo" }, games: { rows: [], moreAfter: false }, session: null, showing: null },
} as unknown as RobotHeld;

/** The child's screen over a robot whose voice is as `voice` says at each ask. */
function Screen({ voice }: { readonly voice: () => VoiceState }) {
	const hold = useHeld(MyMarks, {}, []);
	const plain = hold.kind === "ready" ? hold.held.plain : undefined;
	// The screen asks this robot for its voice only; the rest of Play is never reached.
	const play = useMemo(
		() => plain && ({ ...plain, voiceState: async () => ({ state: voice() }), voiceUrl: async () => ({ url: ROOM }) } as unknown as Play),
		[plain, voice],
	);
	return play === undefined ? null : <KidView held={HELD} play={play} />;
}

const ready = (): VoiceState => "ready";

// Mario, 2026-12-25: a boy talks while he plays, and the robot takes it as said to it.
it("sends no sound while the microphone is off, and sends it again once it is on", async () => {
	const { speak } = standInMicrophone();
	const sent = standInRoom();
	const page = await componentPage({ as: "participant" });
	page.render(<Screen voice={ready} />);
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

it("is quiet while the robot has no voice, asks for no microphone, and listens by itself once it has one", async () => {
	const microphone = standInMicrophone();
	const room = standInRoom();
	let state: VoiceState = "missing";
	let asked = 0;
	const voice = () => {
		asked++;
		return state;
	};
	const page = await componentPage({ as: "participant" });
	page.render(<Screen voice={voice} />);
	await page.screen.findByRole("button", { name: "Robo" });
	await waitFor(() => assert.ok(asked > 0, "the robot's voice asked"));
	const words = () => document.querySelector("[data-phase]")!.textContent;
	assert.equal(words(), "");
	// A tap on the face starts nothing either.
	await page.user.click(page.screen.getByRole("button", { name: "Robo" }));
	assert.deepEqual([words(), page.screen.queryByRole("button", { name: "Microphone" }), microphone.asked()], ["", null, 0]);
	state = "ready";
	await page.screen.findByText("I'm listening", undefined, { timeout: 15_000 });
	assert.equal(microphone.asked(), 1);
	// The speech server goes (its plugin removed): quiet again, the microphone let go.
	state = "missing";
	room.close(1013);
	await waitFor(() => assert.equal(words(), ""));
	assert.deepEqual([page.screen.queryByRole("button", { name: "Microphone" }), microphone.open()], [null, 0]);
	page.render(null);
});
