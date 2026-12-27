// A voice's sample on the server: `GET <SAMPLE_PATH>/<workspace>/<robot>?voice&speed&language` answers a short sentence
// in that voice as audio/wav, spoken by the Speech service that applies at the lab (`speech.ts`) for a reader who
// configures the robot (Configure: a parent); the child, who doesn't, gets 403. Samples are kept in memory per service,
// voice, speed and text (at most `KEPT` of them, the least recently played going first), so a voice tried again costs
// nothing.

import { type Ctx, checkValue, contribute, WorkspaceId, withTicks } from "@earendil-works/pi-roam/v1";
import { Http, type HttpRequest, type HttpResponse } from "@earendil-works/pi-roam/v1/server";
import { ENGINE, Language, RobotKind, SAMPLE_PATH, SAMPLE_TEXT, VoiceChoice } from "./contract.ts";
import { gamelabPlugin } from "./plugin.ts";
import { speechAt } from "./speech.ts";

/** The most samples kept: a few dozen voices at a few speeds, about 150 KB each. */
const KEPT = 64;

/** Serves the sample route on `host`. */
export function serveSamples(host: Parameters<typeof contribute>[0]): void {
	contribute(host, gamelabPlugin.id("samples"), (self) => {
		const kept = new Map<string, Uint8Array>();
		self.contribute(Http, {
			routes: {
				[`GET ${SAMPLE_PATH}/:workspace/:robot`]: {
					handler: (request, ctx) => sample(request, ctx, kept),
				},
			},
		});
	});
}

async function sample(request: HttpRequest, ctx: Ctx, kept: Map<string, Uint8Array>): Promise<HttpResponse> {
	const { workspace, robot } = request.params;
	const choice = {
		engine: ENGINE,
		voice: request.query.get("voice") ?? "",
		speed: Number(request.query.get("speed") ?? "1"),
	};
	const language = request.query.get("language") ?? "en";
	if (
		checkValue(WorkspaceId, workspace) !== undefined ||
		checkValue(VoiceChoice, choice) !== undefined ||
		checkValue(Language, language) !== undefined
	)
		return { kind: "error", status: 400 };
	if (!(await configures(ctx, workspace as WorkspaceId, robot ?? ""))) return { kind: "error", status: 403 };
	const speech = await speechAt(workspace as WorkspaceId, ctx);
	if (speech === undefined) return { kind: "error", status: 503 };
	const text = SAMPLE_TEXT[language] ?? SAMPLE_TEXT.en!;
	const { voice, speed } = choice;
	const key = JSON.stringify([speech.speech, voice, speed, language, text]);
	let audio = kept.get(key);
	if (audio === undefined) {
		const answer = await speech.door.speak(speech.speech, { text, voice, speed, language }, ctx);
		if (answer === undefined) return { kind: "error", status: 502 };
		audio = answer;
		kept.set(key, audio);
		for (const old of kept.keys()) {
			if (kept.size <= KEPT) break;
			kept.delete(old);
		}
	} else {
		// Played again: the most recently played now.
		kept.delete(key);
		kept.set(key, audio);
	}
	const bytes = audio;
	return {
		kind: "bytes",
		mime: "audio/wav",
		size: bytes.byteLength,
		inline: true,
		read: async (offset, length) => bytes.slice(offset, offset + length),
	};
}

/** Whether the request's person configures robot `robot` of lab `workspace`. */
async function configures(ctx: Ctx, workspace: WorkspaceId, robot: string): Promise<boolean> {
	try {
		return withTicks(await ctx.get(RobotKind.contract, { workspace, thing: robot as never }), "configure") !== undefined;
	} catch {
		return false;
	}
}
