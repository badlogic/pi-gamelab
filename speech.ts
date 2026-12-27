// The robot's speech: whichever Speech service applies at its lab (the voice plugin's: Global's, or a nearer one),
// through the voice plugin's door, which keeps its address and token to itself. Without the voice plugin there is none.

import {
	contribute,
	type Ctx,
	type FacetHost,
	type PiRoamPrincipal,
	type Static,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { SetupState, SpeechId } from "badlogic-voice/contract";
import { type SpeechDoor, SpeechDoors } from "badlogic-voice/contract.server";
import { ENGINE, type Voices } from "./contract.ts";
import { gamelabPlugin } from "./plugin.ts";

/** The voice plugin's door as it is now. */
let current: () => SpeechDoor | undefined = () => undefined;

/** Follows the voice plugin's door on `host`. */
export function serveSpeech(host: FacetHost<PiRoamPrincipal>): void {
	contribute(host, gamelabPlugin.id("speech-door"), (self) => {
		const doors = self.registry(SpeechDoors);
		current = () => doors.value;
	});
}

/** The voice plugin's door; none while the plugin isn't there. */
export const speechDoor = (): SpeechDoor | undefined => current();

/** The Speech service that applies at `workspace`, with how far it is set up and its voices; none applies: undefined. */
export async function speechAt(
	workspace: WorkspaceId,
	ctx: Ctx,
): Promise<
	{ readonly door: SpeechDoor; readonly speech: SpeechId; readonly state: Static<typeof SetupState>; readonly voices: Voices | null } | undefined
> {
	const door = speechDoor();
	const speech = await door?.at(workspace, ctx);
	if (door === undefined || speech === undefined) return undefined;
	const { setup, voices } = await door.look(speech, ctx);
	return {
		door,
		speech,
		state: setup.state,
		voices: voices && {
			engines: [{ id: ENGINE, name: "Supertonic 3", voices: voices.voices, languages: voices.languages }],
			default: { engine: ENGINE, voice: voices.defaultVoice },
		},
	};
}
