// The Voice mode plugin's door as the lab uses it (`badlogic.voice`): speech for other plugins' server code. Restated
// here instead of imported: the lab requires that plugin (`plugin.json`), but bundles nothing of its package. Pi Roam binds
// a registry by its name and version; while the plugin is off, there is no door. Server facets only.
//
// The door hands out no address and no token. It checks no caller either: the lab admits its own (Play on its robot).

import { type Ctx, type KindName, plugin, type Source, type WorkspaceId } from "@earendil-works/pi-roam/v1";

/** Whom a room is told it talks with, and in which language it speaks to them. */
export type RoomPerson = { readonly id: string; readonly name: string; readonly language: string };

/**
 * How far a Speech service is: `ready`; on its way (`starting`, `downloading`); nobody set voice up yet (`unasked`), or it
 * failed or needs an address elsewhere.
 */
export type SpeechState = "ready" | "unasked" | "starting" | "downloading" | "failed" | "elsewhere";

/** Speech at a place, through whichever Speech service applies there. */
export type SpeechDoor = {
	/** The nearest Speech service shown at `workspace`: its own, or one from above (in the end Global's). */
	at(workspace: WorkspaceId, ctx: Ctx): Promise<string | undefined>;
	/** How far `speech` is now (the plugin also says which model speaks; the lab needs only this). */
	look(speech: string, ctx: Ctx): Promise<{ readonly state: SpeechState }>;
	/**
	 * Gives `workspace` a Speech service of its own where it has none, made by `by`, its first model and voice picked for
	 * `language`; answers it. Asked again, the one there; one deleted since is made again, so the lab asks once.
	 */
	give(at: { readonly workspace: WorkspaceId; readonly language: string; readonly by: Source }, ctx: Ctx): Promise<string>;
	/**
	 * A socket into `room` as `person`, its owner, speaking in the voice chosen for `speech`, now and as it changes;
	 * `undefined` while it can't be used. The caller closes it.
	 */
	room(speech: string, room: string, person: RoomPerson, ctx: Ctx): Promise<WebSocket | undefined>;
};

/** The plugin's Speech service kind: there while the plugin is. */
export const SPEECH_KIND = "badlogic.voice.speech" as KindName;

/** The door; `undefined` while the Voice mode plugin isn't there. */
export const SpeechDoors = plugin("badlogic.voice").registry<SpeechDoor, SpeechDoor | undefined>("door", { version: 1 });

