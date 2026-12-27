// What labs kept when each had a speech service of its own: its address, and its token in Secrets. At the plugin's start
// each token is deleted from Secrets, then its row; nobody has to do anything. The things themselves are fixed in their
// labs and stay, given to nobody (`RetiredSpeechKind`, and the set of agents' tools over them, `RetiredToolsKind`).

import { contribute, type FacetHost, type PiRoamPrincipal, reportWarning } from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { Secrets } from "@earendil-works/pi-roam/v1/server/secrets";
import { RetiredSpeechKind, RetiredToolsKind } from "./contract.ts";
import { gamelabPlugin } from "./plugin.ts";
import { LabStore } from "./store.ts";

/** Rows dropped in one go. */
const PAGE = 100;

/** Serves the retired kinds on `host`, and drops what they stored. */
export function serveRetired(host: FacetHost<PiRoamPrincipal>): void {
	thingServer(host, RetiredSpeechKind, {
		implement: () => ({}),
		deleted: async (thing, ctx) => {
			await (await ctx.get(LabStore, {})).clearSpeech({ speech: thing }, ctx);
		},
	});
	thingServer(host, RetiredToolsKind, { implement: () => ({}) });
	contribute(host, gamelabPlugin.id("retired"), (self) => {
		self.onLive(async (ctx) => {
			const store = await ctx.get(LabStore, {});
			const { items } = await store.speeches.all.page({}, PAGE, ctx);
			if (items.length === 0) return;
			const secrets = await ctx.get(Secrets, {});
			for (const { speech, token } of items) {
				try {
					if (token !== "") await secrets.remove({ thing: speech as never, token: token as never }, ctx);
					await store.clearSpeech({ speech }, ctx);
				} catch (error) {
					// Its row stays: the next start tries again.
					reportWarning(`gamelab: an old lab's speech token isn't deleted yet: ${String(error)}`, ctx);
				}
			}
		});
	});
}
