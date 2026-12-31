// The robot's speech: the Speech service that applies at its lab, through the Voice mode plugin's door
// (`voice-door.ts`). Each lab is given one of its own once, with a voice for the robot's language: right after it is
// made, or, for a lab made while that plugin wasn't there (or before labs had one), as soon as it is. Once only: a parent
// who deletes it has the one from above speak instead. Without the plugin nothing here runs, and no lab is worse off.

import {
	contribute,
	type Ctx,
	type FacetHost,
	type PiRoamPrincipal,
	reportWarning,
	sleep,
	type Source,
	until,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime, ThingKinds } from "@earendil-works/pi-roam/v1/server";
import type { VoiceState } from "./contract.ts";
import { gamelabPlugin } from "./plugin.ts";
import { LabStore } from "./store.ts";
import { SPEECH_KIND, type SpeechDoor, SpeechDoors } from "./voice-door.ts";

/** The plugin itself, as the maker of what nobody asked for by hand. */
const BY_PLUGIN: Source = { kind: "plugin", plugin: gamelabPlugin.name };

/** Labs looked at in one go. */
const PAGE = 100;

/** How often, and how long after each other, the door is looked for once its plugin came. */
const DOOR_TRIES = 20;
const DOOR_MS = 250;

/** The door as it is now. */
let current: () => SpeechDoor | undefined = () => undefined;

/** The labs being given one, one after another: a new lab's own make and the look over all labs may meet. */
let giving: Promise<unknown> = Promise.resolve();

/**
 * Follows the Voice mode plugin on `host`: gives the labs that have had none a Speech service each time it comes. Its door
 * is looked up at each use and never waited for: a wait for what isn't installed would be reported as a mistake. That it
 * came shows in the kinds there are.
 */
export function serveSpeech(host: FacetHost<PiRoamPrincipal>): void {
	contribute(host, gamelabPlugin.id("speech-door"), (self) => {
		const runtime = self.registry(ServerRuntime);
		const kinds = self.registry(ThingKinds);
		current = () => runtime.value.host.usableRegistry(SpeechDoors)?.value;
		self.onLive(async (ctx) => {
			// The kind as its plugin registered it: another one after each reload, so also when an older version without a
			// door is replaced by one with it.
			let seen: unknown;
			for (;;) {
				await until(kinds, (now) => now.get(SPEECH_KIND) !== seen, ctx);
				seen = kinds.value.get(SPEECH_KIND);
				if (seen === undefined) continue;
				// The kind may be there a moment before the door.
				for (let tries = 0; tries < DOOR_TRIES && current() === undefined; tries++) await sleep(DOOR_MS, ctx);
				await giveAll(ctx);
			}
		});
	});
}

/** Every lab that was never given a Speech service gets its own. */
async function giveAll(ctx: Ctx): Promise<void> {
	if (current() === undefined) return;
	const store = await ctx.get(LabStore, {});
	let after = "";
	for (;;) {
		const { items } = await store.robots.after.page({ after }, PAGE, ctx);
		for (const { workspace, settings } of items) await giveSpeech(workspace, settings.language, BY_PLUGIN, ctx);
		const last = items.at(-1);
		if (last === undefined || items.length < PAGE) return;
		after = last.robot;
	}
}

/**
 * Gives lab `workspace` a Speech service of its own, made by `by` for a robot speaking `language`, unless it was given one
 * before or the Voice mode plugin isn't there. A failure is told to the log: the lab stands without, and is asked for
 * again at the plugin's next start.
 */
export function giveSpeech(workspace: WorkspaceId, language: string, by: Source, ctx: Ctx): Promise<void> {
	const give = async () => {
		const door = current();
		if (door === undefined) return;
		try {
			const store = await ctx.get(LabStore, {});
			if (await store.wasGiven({ workspace }, ctx)) return;
			await door.give({ workspace, language, by }, ctx);
			await store.setGiven({ workspace }, ctx);
		} catch (error) {
			reportWarning(`gamelab: a lab has no Speech service of its own yet: ${String(error)}`, ctx);
		}
	};
	const mine = giving.then(give);
	giving = mine;
	return mine;
}

/** The Speech service that applies at `workspace` and the door to it; none, or no Voice mode plugin: undefined. */
export async function speechAt(workspace: WorkspaceId, ctx: Ctx) {
	const door = current();
	const speech = await door?.at(workspace, ctx);
	return door === undefined || speech === undefined ? undefined : { door, speech };
}

/** Whether the robot of lab `workspace` can hear and speak now. */
export async function voiceStateAt(workspace: WorkspaceId, ctx: Ctx): Promise<VoiceState> {
	if (current() === undefined) return "missing";
	const found = await speechAt(workspace, ctx);
	if (found === undefined) return "none";
	const { state } = await found.door.look(found.speech, ctx);
	if (state === "ready") return "ready";
	return state === "starting" || state === "downloading" ? "going" : "unset";
}
