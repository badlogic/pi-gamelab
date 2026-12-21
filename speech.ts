// The speech service as the lab reaches it on the server: the nearest one at or above a lab (its own), its token
// lent to one call from Secrets and cleared after, and its voices (`GET /voices`).

import { type Ctx, idOf, ThingsList, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Secrets, withSecret } from "@earendil-works/pi-roam/v1/server/secrets";
import { SpeechKind, type Voices } from "./contract.ts";
import { LabStore } from "./store.ts";

/** A speech service as the lab reaches it: its thing, address and token handle. */
export type SpeechRow = { readonly speech: string; readonly url: string; readonly token: string };

/**
 * The nearest speech service at or above `workspace` (the lab's own, made with it), read as the server; none without
 * one or while its token isn't set.
 */
export async function speechAt(workspace: WorkspaceId, ctx: Ctx): Promise<SpeechRow | undefined> {
	const things = await ctx.get(ThingsList, { workspace, kind: SpeechKind.name, from: "" });
	// The list is sent only while followed: one look, then let go.
	const listed = await things.list.watch(ctx);
	const nearest = listed.value.rows.findLast((row) => !row.hidden);
	await listed.stop();
	const speech = nearest === undefined ? undefined : idOf(SpeechKind, nearest);
	if (speech === undefined) return undefined;
	const row = (await (await ctx.get(LabStore, {})).speeches.one.page({ speech }, 1, ctx)).items[0];
	return row === undefined || row.token === "" ? undefined : row;
}

/** Runs `use` with the speech service's token, cleared after. */
export async function withToken<T>(speech: SpeechRow, ctx: Ctx, use: (token: string) => Promise<T>): Promise<T> {
	const secrets = await ctx.get(Secrets, {});
	return withSecret(secrets, { thing: speech.speech as never, token: speech.token }, (value) =>
		use(new TextDecoder().decode(value)),
		ctx,
	);
}

/** The service's voices (`GET /voices`), the parts the lab reads; null when it doesn't answer. */
export async function fetchVoices(speech: SpeechRow, ctx: Ctx): Promise<Voices | null> {
	if (speech.token === "") return null;
	try {
		const answer = await withToken(speech, ctx, (token) =>
			fetch(`${speech.url}/voices`, {
				headers: { Authorization: `Bearer ${token}` },
				signal: AbortSignal.timeout(10_000),
			}).then((reply) => (reply.ok ? reply.json() : undefined)),
		);
		return voicesOf(answer);
	} catch {
		return null;
	}
}

/** `/voices`' answer as `Voices`, null when it has another shape. */
function voicesOf(answer: unknown): Voices | null {
	const value = answer as {
		engines?: { id?: unknown; name?: unknown; voices?: { id?: unknown; name?: unknown }[]; languages?: { id?: unknown; name?: unknown }[] }[];
		default?: { engine?: unknown; voice?: unknown };
	};
	if (!Array.isArray(value?.engines) || typeof value.default?.engine !== "string") return null;
	const text = (x: unknown) => (typeof x === "string" ? x : "");
	return {
		engines: value.engines.map((engine) => ({
			id: text(engine.id),
			name: text(engine.name),
			voices: (engine.voices ?? []).map((voice) => ({ id: text(voice.id), name: text(voice.name) })),
			languages: (engine.languages ?? []).map((language) => ({ id: text(language.id), name: text(language.name) })),
		})),
		default: { engine: text(value.default.engine), voice: text(value.default.voice) },
	};
}

