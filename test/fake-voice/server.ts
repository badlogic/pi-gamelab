// A stand-in for the Voice mode plugin: its door (registry `door`, version 1) and its Speech service kind, with nothing
// behind them but what the test says (`globalThis.fakeVoice`, `fake-voice.ts`).
import { admin, constant, contribute, defineFacet, editor, idOf, str, ThingsList, viewer } from "@earendil-works/pi-roam/v1";
import { makeThing, Things, thingServer } from "@earendil-works/pi-roam/v1/server";
import type { FakeVoice } from "../fake-voice.ts";
import type { SpeechDoor } from "../../voice-door.ts";
import { voicePlugin } from "./plugin.ts";

const messages = voicePlugin.messages({ en: { read: "Read" } });

const SpeechKind = voicePlugin.thing("speech", {
	version: 1,
	placeAtLeast: { people: editor, agents: admin },
	state: { note: str() },
	ticks: { read: { label: messages.message("read"), gives: ["note"], atLeast: viewer } },
	seed: { name: "Speech service", input: {} },
});
const Doors = voicePlugin.registry<SpeechDoor, SpeechDoor | undefined>("door", { version: 1 });
const fake = () => (globalThis as unknown as { fakeVoice: FakeVoice }).fakeVoice;

export default defineFacet((host) => {
	thingServer(host, SpeechKind, { implement: () => ({ note: () => constant("") }) });
	host.serve(Doors, { compose: (table) => table[0]?.value });
	const door: SpeechDoor = {
		at: async (workspace, ctx) => (await shown(workspace, ctx)).at(-1)?.thing,
		look: async () => ({ state: fake().state }),
		give: async ({ workspace, language, by }, ctx) => {
			fake().given.push({ workspace, language, by: by.kind });
			if (fake().refuses) throw new Error("the stand-in refuses");
			const own = (await shown(workspace, ctx)).find((row) => row.from === null);
			if (own !== undefined) return own.thing;
			const things = await ctx.get(Things, {});
			return (await makeThing(things, SpeechKind, { workspace, name: "Speech service", input: {}, by }, ctx)).thing;
		},
		room: async (speech, room, person) => {
			if (fake().state !== "ready") return undefined;
			fake().rooms.push({ speech, room, person });
			return new WebSocket(fake().url);
		},
	};
	contribute(host, voicePlugin.id("door-here"), (self) => {
		self.contribute(Doors, door);
	});
});

async function shown(workspace: Parameters<SpeechDoor["at"]>[0], ctx: Parameters<SpeechDoor["at"]>[1]) {
	const things = await ctx.get(ThingsList, { workspace, kind: SpeechKind.name, from: "" });
	const listed = await things.list.watch(ctx);
	await listed.stop();
	return listed.value.rows.filter((row) => !row.hidden && idOf(SpeechKind, row) !== undefined);
}
