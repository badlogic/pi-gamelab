// The Speech service's page parts: its rows in the lab's make form (the address, prefilled with p2's speech service, and
// the token, masked: staged on the server as the person types, so the make's input carries only its handle) and its
// Settings part (the address, the token set or not with a field for a new one, and whether the service answers with
// its voices). Admins of the lab change it (Manage).

import {
	InputRow,
	RowList,
	SheetFrame,
	type ThingSettingsProps,
	useAction,
	useHeld,
	useMessages,
	useSheet,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useMemo, useState } from "react";
import { DEFAULT_SPEECH_URL, SpeechAttempts, type SpeechKind, type Voices } from "./contract.ts";
import { AutosaveRow } from "./autosave-row.tsx";
import { stopSample, VoiceList } from "./voice-list.tsx";
import { messages } from "./plugin.ts";
import type { SpeechManage } from "./robot-held.ts";

/** An address the service is reached at. */
export const ADDRESS = /^https?:\/\/[^\s/]+(\/\S*)?$/;

/** An address as stored: trimmed, no trailing slash. */
const normalizeAddress = (text: string) => text.trim().replace(/\/+$/, "");

/** What the lab's make form asks of its speech service: the address, and the token (none: set later in Settings). */
export type SpeechEntry = { readonly url: string; readonly token: string };

/** The first entry: p2's speech service, no token. */
export const SPEECH_ENTRY: SpeechEntry = { url: DEFAULT_SPEECH_URL, token: "" };

/**
 * The speech service's part of the lab's make input for `entry`: its address and the staged token's handle (none
 * without a token), or why it isn't ready yet (`missing` with its line, `waiting` while the token is staged).
 */
export type SpeechMakeState =
	| { readonly kind: "ready"; readonly input: { readonly speechUrl: string; readonly speechAttempt?: string } }
	| { readonly kind: "missing"; readonly line: string }
	| { readonly kind: "waiting" };

/** The speech service's part of the make input for `entry`, the token staged once it stops changing. */
export function useSpeechMake(entry: SpeechEntry): SpeechMakeState {
	const { t } = useMessages(messages);
	const staging = useStaged(entry.token);
	// One object per entry and staging: the form's state follows it by identity.
	return useMemo((): SpeechMakeState => {
		if (!ADDRESS.test(entry.url.trim())) return { kind: "missing", line: t("address") };
		const speechUrl = normalizeAddress(entry.url);
		if (entry.token === "") return { kind: "ready", input: { speechUrl } };
		if (staging.kind === "failed") return { kind: "missing", line: staging.error };
		if (staging.kind === "waiting") return { kind: "waiting" };
		return { kind: "ready", input: { speechUrl, speechAttempt: staging.attempt } };
	}, [entry, staging, t]);
}

/** The make form's speech rows: the address and the token (masked; empty: set later in the lab's Settings). */
export function SpeechMakeRows({ entry, onChange }: { readonly entry: SpeechEntry; readonly onChange: (entry: SpeechEntry) => void }) {
	const { t } = useMessages(messages);
	return (
		<RowList data={{ "data-speech-make": "" }}>
			<InputRow label={t("address")} onChange={(url) => onChange({ ...entry, url })} value={entry.url} />
			<InputRow label={t("tokenOptional")} onChange={(token) => onChange({ ...entry, token })} secret value={entry.token} />
		</RowList>
	);
}

/** Where staging the token now stands: waiting (until it stops changing and the server answers), its handle, or why not. */
type Staging =
	| { readonly kind: "waiting" }
	| { readonly kind: "staged"; readonly attempt: string }
	| { readonly kind: "failed"; readonly error: string };

const WAITING: Staging = { kind: "waiting" };

/**
 * `token` staged on the server (`SpeechAttempts.stage`) once it stops changing: its handle, or the refusal's words, for
 * the staging asked now only. Each edit is a new request (one object per `attempts` and token, so typing back to an
 * earlier token asks again): an answer to an earlier request, also one for the same text, never shows.
 */
function useStaged(token: string): Staging {
	const attempts = useAttempts();
	const request = useMemo(
		() => (attempts === undefined || token === "" ? undefined : { attempts, token }),
		[attempts, token],
	);
	const [staged, setStaged] = useState<{ readonly request: object; readonly staging: Staging }>();
	// Each token's staging goes at once, an older one's answer dropped (`overlap`).
	const action = useAction(attempts);
	const run = useEffectEvent(action.overlap);
	useEffect(() => {
		if (request === undefined) return;
		let gone = false;
		const timer = setTimeout(() => {
			void run((ctx) => request.attempts.stage({ token: request.token }, ctx)).then((answer) => {
				if (gone) return;
				setStaged({
					request,
					staging:
						answer.kind === "done"
							? { kind: "staged", attempt: answer.value.attempt }
							: { kind: "failed", error: answer.error },
				});
			});
		}, 300);
		return () => {
			gone = true;
			clearTimeout(timer);
		};
	}, [request]);
	return request !== undefined && staged?.request === request ? staged.staging : WAITING;
}

/** The token staging (a person's): its `stage` once ready. */
function useAttempts() {
	const hold = useHeld(SpeechAttempts, NO_PARAMS, NO_READ);
	return hold.kind === "ready" ? hold.held.plain : undefined;
}

/** The staging object's params: one per Pi. */
const NO_PARAMS = {};

/** The staging object has no state: nothing read. */
const NO_READ = [] as const;

/** What the Settings part reads: the address and whether a token is set (Read gives both). */
export const SETTINGS_READ = ["url", "tokenSet"] as const;

/** The Settings part: the address and a new token, each saving itself; whether a token is set; the voices. */
export function SpeechSettings({
	workspace,
	thing,
	held,
	readOnly,
}: ThingSettingsProps<typeof SpeechKind, typeof SETTINGS_READ>) {
	const { t } = useMessages(messages);
	const sheet = useSheet();
	const manage = readOnly ? undefined : held.can.manage;
	const { url, tokenSet } = held.data;
	const voices = useVoices(manage, url, tokenSet);
	const count = voices === undefined || voices === null ? voices : voices.engines.reduce((sum, engine) => sum + engine.voices.length, 0);
	return (
		<>
		<RowList data={{ "data-speech-settings": "" }}>
			<AutosaveRow
				of={manage}
				check={(text) => (ADDRESS.test(text) ? undefined : t("addressInvalid"))}
				data={{ "data-speech-address": "" }}
				label={t("address")}
				normalize={normalizeAddress}
				save={manage && ((url, ctx) => manage.setUrl({ url }, ctx))}
				value={url}
			/>
			<ValueRow data={{ "data-speech-token": String(tokenSet) }} label={t("token")} value={tokenSet ? t("tokenSet") : t("tokenNotSet")} />
			{manage === undefined ? null : (
				<AutosaveRow
					of={manage}
					data={{ "data-speech-new-token": "" }}
					label={t("tokenNew")}
					save={(token, ctx) => manage.setToken({ token }, ctx)}
					secret
					value=""
				/>
			)}
			{manage === undefined ? null : (
				<ValueRow
					data={{ "data-speech-voices": count === undefined ? "" : String(count) }}
					label={t("voices")}
					onChoose={voices === undefined || voices === null ? undefined : () => sheet.open(VOICES)}
					value={count === undefined ? "…" : count === null ? t("voicesNone") : String(count)}
				/>
			)}
		</RowList>
		{voices !== undefined && voices !== null && sheet.isOpen(VOICES) ? (
			<SheetFrame
				onClose={() => {
					stopSample();
					sheet.close();
				}}
				title={t("voices")}
			>
				<VoiceList from={{ workspace, kind: "speech", thing }} language={undefined} speed={1} voices={voices} />
			</SheetFrame>
		) : null}
		</>
	);
}

/** The voices sheet. */
const VOICES = "voices";

/** The service's voices, asked again when its address or token changes; null when it doesn't answer. */
function useVoices(manage: SpeechManage | undefined, url: string, tokenSet: boolean): Voices | null | undefined {
	const [voices, setVoices] = useState<Voices | null | undefined>(undefined);
	// Asked again for a new address or token at once (`overlap`), the older answer dropped.
	const action = useAction(manage);
	const run = useEffectEvent(action.overlap);
	useEffect(() => {
		if (manage === undefined) return;
		let gone = false;
		setVoices(undefined);
		void run((ctx) => manage.listVoices({}, ctx)).then((answer) => {
			if (!gone) setVoices(answer.kind === "done" ? answer.value : null);
		});
		return () => {
			gone = true;
		};
	}, [manage, url, tokenSet]);
	return voices;
}
