// The Speech service's page parts: its make form (the address, prefilled with p2's speech service, and the token,
// masked: staged on the server as the owner types, so the make's input carries only its handle) and its Settings part
// (the address with Save, the token set or not with a field for a new one, and whether the service answers with its
// voices). Only an owner makes or changes one (Manage, Admin of Pi).

import { BACKGROUND_CONTEXT, withTicks } from "@earendil-works/p4/v1";
import {
	InputRow,
	type MakeProps,
	RowList,
	SheetFrame,
	type ThingSettingsProps,
	useHeld,
	useMakeState,
	useMessages,
	useSheet,
	useWatch,
	ValueRow,
} from "@earendil-works/p4/v1/web";
import { useEffect, useState } from "react";
import { DEFAULT_SPEECH_URL, SpeechAttempts, SpeechKind, type SpeechManage, type Voices } from "./contract.ts";
import { AutosaveRow } from "./autosave-row.tsx";
import { stopSample, VoiceList } from "./voice-list.tsx";
import { messages } from "./plugin.ts";

/** An address the service is reached at. */
const ADDRESS = /^https?:\/\/[^\s/]+(\/\S*)?$/;

/** An address as stored: trimmed, no trailing slash. */
const normalizeAddress = (text: string) => text.trim().replace(/\/+$/, "");

/** The make form: address and token, ready once the token is staged. */
export function SpeechMake({ onState }: MakeProps<{ url: string; attempt: string }>) {
	const { t } = useMessages(messages);
	const [url, setUrl] = useState(DEFAULT_SPEECH_URL);
	const [token, setToken] = useState("");
	const attempt = useStaged(token);
	useMakeState(
		onState,
		() =>
			!ADDRESS.test(url.trim())
				? { kind: "missing", line: t("address") }
				: token === ""
					? { kind: "missing", line: t("token") }
					: attempt === undefined
						? { kind: "waiting" }
						: { kind: "ready", input: { url: url.trim(), attempt } },
		[url, token, attempt, t],
	);
	return (
		<RowList data={{ "data-speech-make": "" }}>
			<InputRow label={t("address")} onChange={setUrl} value={url} />
			<InputRow label={t("token")} onChange={setToken} secret value={token} />
		</RowList>
	);
}

/** `token` staged on the server (`SpeechAttempts.stage`) once it stops changing: its handle, `undefined` until then. */
function useStaged(token: string): string | undefined {
	const attempts = useHeld(SpeechAttempts, {});
	const [staged, setStaged] = useState<{ token: string; attempt: string } | undefined>(undefined);
	useEffect(() => {
		if (attempts === undefined || token === "") return;
		let gone = false;
		const timer = setTimeout(() => {
			attempts.stage({ token }, BACKGROUND_CONTEXT).then(
				({ attempt }) => !gone && setStaged({ token, attempt }),
				() => {},
			);
		}, 300);
		return () => {
			gone = true;
			clearTimeout(timer);
		};
	}, [attempts, token]);
	return staged?.token === token ? staged.attempt : undefined;
}

/** The Settings part: the address and a new token, each saving itself; whether a token is set; the voices. */
export function SpeechSettings({ workspace, thing, ref, readOnly }: ThingSettingsProps<typeof SpeechKind>) {
	const { t } = useMessages(messages);
	const sheet = useSheet();
	const read = withTicks(ref, "read");
	const manage = readOnly ? undefined : withTicks(ref, "manage");
	const url = useWatch(read?.url);
	const tokenSet = useWatch(read?.tokenSet);
	const attempts = useHeld(SpeechAttempts, manage === undefined ? undefined : {});
	const voices = useVoices(manage, url, tokenSet);
	if (url === undefined || tokenSet === undefined) return null;
	const count = voices === undefined || voices === null ? voices : voices.engines.reduce((sum, engine) => sum + engine.voices.length, 0);
	return (
		<>
		<RowList data={{ "data-speech-settings": "" }}>
			<AutosaveRow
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
					data={{ "data-speech-new-token": "" }}
					label={t("tokenNew")}
					save={async (token, ctx) => {
						const { attempt } = await attempts.stage({ token }, ctx);
						await manage.setToken({ attempt }, ctx);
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
function useVoices(
	manage: SpeechManage | undefined,
	url: string | undefined,
	tokenSet: boolean | undefined,
): Voices | null | undefined {
	const [voices, setVoices] = useState<Voices | null | undefined>(undefined);
	useEffect(() => {
		if (manage === undefined || url === undefined) return;
		let gone = false;
		setVoices(undefined);
		manage.listVoices({}, BACKGROUND_CONTEXT).then(
			(answer: Voices | null) => !gone && setVoices(answer),
			() => !gone && setVoices(null),
		);
		return () => {
			gone = true;
		};
	}, [manage, url, tokenSet]);
	return voices;
}
