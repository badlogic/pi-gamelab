// The Speech service's page parts: its make form (the address, prefilled with p2's speech service, and the token,
// masked: staged on the server as the owner types, so the make's input carries only its handle) and its Settings part
// (the address with Save, the token set or not with a field for a new one, and whether the service answers with its
// voices). Only an owner makes or changes one (Manage, Admin of Pi).

import {
	InputRow,
	type MakeProps,
	RowList,
	SheetFrame,
	type ThingSettingsProps,
	useAction,
	useHeld,
	useMakeState,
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
const ADDRESS = /^https?:\/\/[^\s/]+(\/\S*)?$/;

/** An address as stored: trimmed, no trailing slash. */
const normalizeAddress = (text: string) => text.trim().replace(/\/+$/, "");

/** The make form: address and token, ready once the token is staged; a refused staging is its line until the next edit. */
export function SpeechMake({ onState }: MakeProps<{ url: string; attempt: string }>) {
	const { t } = useMessages(messages);
	const [url, setUrl] = useState(DEFAULT_SPEECH_URL);
	const [token, setToken] = useState("");
	const staging = useStaged(token);
	useMakeState(
		onState,
		() =>
			!ADDRESS.test(url.trim())
				? { kind: "missing", line: t("address") }
				: token === ""
					? { kind: "missing", line: t("token") }
					: staging.kind === "failed"
						? { kind: "missing", line: staging.error }
						: staging.kind === "waiting"
							? { kind: "waiting" }
							: { kind: "ready", input: { url: url.trim(), attempt: staging.attempt } },
		[url, token, staging, t],
	);
	return (
		<RowList data={{ "data-speech-make": "" }}>
			<InputRow label={t("address")} onChange={setUrl} value={url} />
			<InputRow label={t("token")} onChange={setToken} secret value={token} />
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
	const attempts = useAttempts(true);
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

/** The owner's token staging, held while `wanted`: its `stage` once ready. */
function useAttempts(wanted: boolean) {
	const hold = useHeld(SpeechAttempts, wanted ? NO_PARAMS : undefined, NO_READ);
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
	const attempts = useAttempts(manage !== undefined);
	// A new token's first step, staging it on the staging object: its own action on that object, so a save out keeps it
	// held as the row's keeps the speech service.
	const staging = useAction(attempts);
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
			{manage === undefined || attempts === undefined ? null : (
				<AutosaveRow
					of={manage}
					data={{ "data-speech-new-token": "" }}
					label={t("tokenNew")}
					save={async (token, ctx) => {
						const staged = await staging.overlap((stageCtx) => attempts.stage({ token }, stageCtx));
						// Refused: the save is too, with the staging's words.
						if (staged.kind === "failed") throw new Error(staged.error);
						await manage.setToken({ attempt: staged.value.attempt }, ctx);
					}}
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
