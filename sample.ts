// A voice's sample on the server: `GET <SAMPLE_PATH>/<workspace>/<robot|speech>/<thing>?engine&voice&speed&language`
// answers a short sentence in that voice as audio/wav, synthesized by the speech service (`POST /speak`, its token from
// Secrets, never on the page) for a reader who configures the robot (Configure: a parent) or manages the speech
// service (Manage: an Admin of the lab); the child, who has neither, gets 403. Samples are kept in memory per service, voice,
// speed and text (at most `KEPT` of them, the least recently played going first), so a voice tried again costs nothing.

import { type Ctx, checkValue, contribute, WorkspaceId, withTicks } from "@earendil-works/pi-roam/v1";
import { Http, type HttpRequest, type HttpResponse } from "@earendil-works/pi-roam/v1/server";
import { Language, RobotKind, SAMPLE_PATH, SAMPLE_TEXT, SpeechKind, VoiceChoice } from "./contract.ts";
import { gamelabPlugin } from "./plugin.ts";
import { type SpeechRow, speechAt, withToken } from "./speech.ts";
import { LabStore } from "./store.ts";

/** The most samples kept: a few dozen voices at a few speeds, about 150 KB each. */
const KEPT = 64;

/** Serves the sample route on `host`. */
export function serveSamples(host: Parameters<typeof contribute>[0]): void {
	contribute(host, gamelabPlugin.id("samples"), (self) => {
		const kept = new Map<string, Uint8Array>();
		self.contribute(Http, {
			routes: {
				[`GET ${SAMPLE_PATH}/:workspace/:kind/:thing`]: {
					handler: (request, ctx) => sample(request, ctx, kept),
				},
			},
		});
	});
}

async function sample(request: HttpRequest, ctx: Ctx, kept: Map<string, Uint8Array>): Promise<HttpResponse> {
	const { workspace, kind, thing } = request.params;
	const choice = {
		engine: request.query.get("engine") ?? "",
		voice: request.query.get("voice") ?? "",
		speed: Number(request.query.get("speed") ?? "1"),
	};
	const language = request.query.get("language") ?? "en";
	if (
		checkValue(WorkspaceId, workspace) !== undefined ||
		checkValue(VoiceChoice, choice) !== undefined ||
		checkValue(Language, language) !== undefined ||
		(kind !== "robot" && kind !== "speech")
	)
		return { kind: "error", status: 400 };
	const speech = await allowed(ctx, workspace as WorkspaceId, kind, thing ?? "");
	if (speech === undefined) return { kind: "error", status: 403 };
	const text = SAMPLE_TEXT[language] ?? SAMPLE_TEXT.en!;
	const key = JSON.stringify([speech.speech, speech.url, choice.engine, choice.voice, choice.speed, language, text]);
	let audio = kept.get(key);
	if (audio === undefined) {
		const answer = await withToken(speech, ctx, (token) => synthesize(speech, token, choice, language, text));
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

/** The speech service a reader may sample from `thing` (a robot they configure, a service they manage); else none. */
async function allowed(ctx: Ctx, workspace: WorkspaceId, kind: string, thing: string): Promise<SpeechRow | undefined> {
	try {
		if (kind === "robot") {
			const ref = await ctx.get(RobotKind.contract, { workspace, thing: thing as never });
			return withTicks(ref, "configure") === undefined ? undefined : await speechAt(workspace, ctx);
		}
		const ref = await ctx.get(SpeechKind.contract, { workspace, thing: thing as never });
		if (withTicks(ref, "manage") === undefined) return undefined;
		const row = (await (await ctx.get(LabStore, {})).speeches.one.page({ speech: thing }, 1, ctx)).items[0];
		return row === undefined || row.token === "" ? undefined : row;
	} catch {
		return undefined;
	}
}

/** The service's `POST /speak` of `text`: the WAV's bytes, none when it refuses. */
async function synthesize(
	speech: SpeechRow,
	token: string,
	choice: { engine: string; voice: string; speed: number },
	language: string,
	text: string,
): Promise<Uint8Array | undefined> {
	const ask = (withLanguage: boolean) =>
		fetch(`${speech.url}/speak`, {
			method: "POST",
			headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
			body: JSON.stringify({ text, ...choice, ...(withLanguage ? { language } : {}) }),
			signal: AbortSignal.timeout(30_000),
		});
	let reply = await ask(true);
	// An engine without the language (English-only voices) says it in its own.
	if (reply.status === 400) reply = await ask(false);
	return reply.ok ? new Uint8Array(await reply.arrayBuffer()) : undefined;
}
