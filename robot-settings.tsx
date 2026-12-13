// The robot's Settings part (its thing's Settings face, opened from the lab's Settings, What is here): the robot's
// name, the child's name and age, the language, the voice and its speed (the speech service's voices), the hosts a
// game may load from. Each row applies at once (a text on Save or Enter); read only without Configure.

import { Stack } from "@earendil-works/elanor-react";
import { BACKGROUND_CONTEXT, type Context, checkValue } from "@earendil-works/p4/v1";
import {
	ErrorLine,
	type Held,
	PickRow,
	RowList,
	SheetFrame,
	type ThingSettingsProps,
	useAction,
	useMessages,
	useSheet,
	ValueRow,
} from "@earendil-works/p4/v1/web";
import { useEffect, useState } from "react";
import { type RobotKind, SOURCES_MAX, SourceHost, type VoiceChoice, type Voices } from "./contract.ts";
import { playSample, type SampleFrom, stopSample, VoiceList } from "./voice-list.tsx";
import { AutosaveRow } from "./autosave-row.tsx";
import { messages } from "./plugin.ts";
import type { Configure } from "./robot-held.ts";

/** The languages a lab offers (the speech service's Supertonic speaks them; Parakeet hears them). */
export const LANGUAGES = [
	{ value: "de", label: "Deutsch" },
	{ value: "en", label: "English" },
	{ value: "fr", label: "Français" },
	{ value: "it", label: "Italiano" },
	{ value: "es", label: "Español" },
] as const;

/** The speeds offered. */
const SPEEDS = [
	{ value: "0.8", label: "0.8×" },
	{ value: "0.9", label: "0.9×" },
	{ value: "1", label: "1×" },
	{ value: "1.1", label: "1.1×" },
	{ value: "1.2", label: "1.2×" },
] as const;

/** What the Settings part reads: the robot's settings (Play gives them). */
export const SETTINGS_READ = ["settings"] as const;

/** The robot's Settings part. */
export function RobotSettings({
	workspace,
	thing,
	held,
	readOnly,
}: ThingSettingsProps<typeof RobotKind, typeof SETTINGS_READ>) {
	const configure = readOnly ? undefined : held.can.configure;
	return <Rows configure={configure} from={{ workspace, kind: "robot", thing }} held={held} />;
}

/** The robot's voice sheet. */
const VOICES = "voices";

/** The name of `choice` among `voices` ("engine · voice"); none for the service's default. */
function voiceName(voices: Voices, choice: VoiceChoice | null): string | undefined {
	if (choice === null) return undefined;
	const engine = voices.engines.find((each) => each.id === choice.engine);
	const voice = engine?.voices.find((each) => each.id === choice.voice);
	return engine === undefined || voice === undefined ? `${choice.engine} · ${choice.voice}` : `${engine.name} · ${voice.name}`;
}


/** The robot's settings as rows, each applying at once through `configure` (none: read only). */
function Rows({
	held,
	configure,
	from,
}: {
	readonly held: Held<typeof RobotKind.contract, typeof SETTINGS_READ>;
	readonly configure: Configure | undefined;
	readonly from: SampleFrom;
}) {
	const { t } = useMessages(messages);
	const { settings } = held.data;
	const sheet = useSheet();
	const action = useAction(held);
	// Picks apply at once (`set`); a text saves itself (`save`, through its row).
	const set = configure === undefined ? undefined : (changes: Parameters<Configure["setSettings"]>[0]) =>
		action.run((ctx) => configure.setSettings(changes, ctx));
	const save =
		configure === undefined
			? undefined
			: (changes: Parameters<Configure["setSettings"]>[0], ctx: Context) => configure.setSettings(changes, ctx);
	const voices = useVoices(configure);
	const voiceOptions = [
		{ value: "", label: t("voiceDefault") },
		...(voices?.engines ?? [])
			.filter((each) => each.languages.length === 0 || each.languages.some((language) => language.id === settings.language))
			.flatMap((each) => each.voices.map((voice) => ({ value: `${each.id}/${voice.id}`, label: `${each.name} · ${voice.name}` }))),
	];
	return (
		<Stack gap="xxSmall">
			<RowList data={{ "data-robot-settings": "" }}>
				<AutosaveRow label={t("robot")} save={save && ((robot, ctx) => save({ robot }, ctx))} value={settings.robot} />
				<AutosaveRow label={t("child")} save={save && ((child, ctx) => save({ child }, ctx))} value={settings.child} />
				<AutosaveRow
					check={(age) => (/^\d{0,2}$/.test(age) && Number(age) <= 18 ? undefined : t("ageInvalid"))}
					label={t("age")}
					save={save && ((age, ctx) => save({ age: age === "" ? 0 : Number(age) }, ctx))}
					value={settings.age === 0 ? "" : String(settings.age)}
				/>
				<PickRow
					label={t("language")}
					onPick={set && ((language) => set({ language }))}
					options={LANGUAGES}
					value={settings.language as (typeof LANGUAGES)[number]["value"]}
				/>
				{voices === null || voices === undefined ? (
					<ValueRow label={t("voice")} value={voices === null ? t("voicesNone") : "…"} />
				) : (
					<ValueRow
						data={{ "data-robot-voice": "" }}
						label={t("voice")}
						onChoose={() => sheet.open(VOICES)}
						value={voiceName(voices, settings.voice) ?? t("voiceDefault")}
					/>
				)}
				{settings.voice === null ? null : (
					<PickRow
						label={t("speed")}
						onPick={
							set &&
							((speed) => {
								if (settings.voice === null) return;
								const voice = { ...settings.voice, speed: Number(speed) };
								set({ voice });
								playSample(from, voice, settings.language);
							})
						}
						options={SPEEDS}
						value={(SPEEDS.find((each) => Number(each.value) === settings.voice?.speed)?.value ?? "1") as "1"}
					/>
				)}
				<AutosaveRow
					check={(text) => {
						const wrong = hostsOf(text).find((host) => checkValue(SourceHost, host) !== undefined);
						return wrong === undefined ? undefined : t("sourcesInvalid", wrong);
					}}
					description={t("sourcesNote")}
					label={t("sources")}
					placeholder={t("sourcesEdit")}
					save={save && ((text, ctx) => save({ sources: [...new Set(hostsOf(text))].slice(0, SOURCES_MAX) }, ctx))}
					value={settings.sources.join(", ")}
				/>
			</RowList>
			<ErrorLine text={action.error} />
			{voices !== null && voices !== undefined && sheet.isOpen(VOICES) ? (
				<SheetFrame
					onClose={() => {
						stopSample();
						sheet.close();
					}}
					title={t("voice")}
				>
					<VoiceList
						from={from}
						language={settings.language}
						onSelect={set && ((voice) => set({ voice }))}
						selected={settings.voice}
						speed={settings.voice?.speed ?? 1}
						voices={voices}
					/>
				</SheetFrame>
			) : null}
		</Stack>
	);
}

/** The speech service's voices for a reader who configures (`undefined` while asked, `null`: none answers). */
function useVoices(configure: Configure | undefined): Voices | null | undefined {
	const [voices, setVoices] = useState<Voices | null | undefined>(undefined);
	useEffect(() => {
		if (configure === undefined) return;
		let gone = false;
		configure.voices({}, BACKGROUND_CONTEXT).then(
			(answer: Voices | null) => !gone && setVoices(answer),
			() => !gone && setVoices(null),
		);
		return () => {
			gone = true;
		};
	}, [configure]);
	return configure === undefined ? null : voices;
}

/** The hosts a sources text names (by commas, spaces or lines), lower case. */
function hostsOf(text: string): string[] {
	return text
		.split(/[\s,]+/)
		.map((host) => host.trim().toLowerCase())
		.filter((host) => host !== "");
}
