// What the tests say for the Voice mode plugin's stand-in (`fake-voice/`), and what the lab asked of it.
import { fileURLToPath } from "node:url";
import type { RoomPerson, SpeechState } from "../voice-door.ts";

export type FakeVoice = {
	/** How far voice is set up. */
	state: SpeechState;
	/** Whether giving a lab a Speech service fails. */
	refuses: boolean;
	/** The speech server's room socket. */
	url: string;
	readonly given: { workspace: string; language: string; by: string }[];
	readonly rooms: { speech: string; room: string; person: RoomPerson }[];
};

export const FAKE_VOICE = fileURLToPath(new URL("./fake-voice/", import.meta.url));

/** The stand-in's state, one for the process (the plugin's server facet reads the same). */
export const fakeVoice: FakeVoice = { state: "ready", refuses: false, url: "", given: [], rooms: [] };
(globalThis as unknown as { fakeVoice: FakeVoice }).fakeVoice = fakeVoice;
