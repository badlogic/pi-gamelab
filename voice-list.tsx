// The speech service's voices as choices by engine: the robot's Voice sheet (a tap picks the voice, moves the ✓ and
// plays it once) and the Speech service's Voices sheet (a tap plays it once). Samples come from the
// lab's sample route (`sample.ts`: synthesized on the server, kept there per voice, speed and text) as the signed-in
// person; one plays at a time, a new one stopping the one before.

import { BACKGROUND_CONTEXT, reportError, SIGN_IN_STORAGE, type WorkspaceId } from "@earendil-works/p4/v1";
import { CheckIcon, ChoiceList, ChoiceRow, RowHeading, useMessages } from "@earendil-works/p4/v1/web";
import { SAMPLE_PATH, type VoiceChoice, type Voices } from "./contract.ts";
import { messages } from "./plugin.ts";

/** Whose voices: a robot (its parent: Configure) or the speech service (its owner: Manage), where it is seen. */
export type SampleFrom = { readonly workspace: WorkspaceId; readonly kind: "robot" | "speech"; readonly thing: string };

/** The sample playing now, stopped by the next. */
let playing: { readonly context: AudioContext; readonly source: AudioBufferSourceNode } | undefined;

/** Plays `choice`'s sample in `language` (the one before stopped). */
export function playSample(from: SampleFrom, choice: VoiceChoice, language: string): void {
	stopSample();
	// The context is made in the tap, so the browser lets it play.
	const context = new AudioContext();
	const query = new URLSearchParams({ engine: choice.engine, voice: choice.voice, speed: String(choice.speed), language });
	const token = localStorage.getItem(SIGN_IN_STORAGE) ?? "";
	fetch(`${SAMPLE_PATH}/${from.workspace}/${from.kind}/${from.thing}?${query}`, {
		headers: { Authorization: `Bearer ${token}` },
	})
		.then(async (reply) => {
			if (!reply.ok) throw new Error(`HTTP ${reply.status}`);
			const buffer = await context.decodeAudioData(await reply.arrayBuffer());
			if (playing !== undefined && playing.context !== context) return;
			const source = context.createBufferSource();
			source.buffer = buffer;
			source.connect(context.destination);
			source.onended = () => {
				if (playing?.source === source) stopSample();
			};
			playing = { context, source };
			source.start();
		})
		.catch((error: unknown) => {
			void context.close();
			reportError("gamelab: a voice's sample", error, BACKGROUND_CONTEXT);
		});
	playing = { context, source: context.createBufferSource() };
}

/** Stops the sample playing, if any. */
export function stopSample(): void {
	const was = playing;
	playing = undefined;
	if (was === undefined) return;
	try {
		was.source.stop();
	} catch {}
	void was.context.close();
}

/**
 * The voices of `voices` that speak `language` (every one when it is undefined), by engine, as choices. With
 * `onSelect`: "The service's default" first, ✓ on `selected`, a tap picks the voice at once and plays it once;
 * without: a tap plays it once.
 */
export function VoiceList({
	voices,
	language,
	speed,
	from,
	selected,
	onSelect,
}: {
	readonly voices: Voices;
	readonly language: string | undefined;
	readonly speed: number;
	readonly from: SampleFrom;
	readonly selected?: VoiceChoice | null;
	/** Picks a voice, or the service's default (null). */
	readonly onSelect?: (choice: VoiceChoice | null) => void;
}) {
	const { t } = useMessages(messages);
	const sampleLanguage = language ?? "en";
	const engines = voices.engines.filter(
		(engine) =>
			language === undefined || engine.languages.length === 0 || engine.languages.some((each) => each.id === language),
	);
	const mark = (on: boolean) => (on ? <CheckIcon /> : null);
	return (
		<div data-voice-list="">
			{onSelect === undefined ? null : (
				<ChoiceList>
					<ChoiceRow
						current={selected === null || selected === undefined}
						data={{ "data-voice-row": "" }}
						end={mark(selected === null || selected === undefined)}
						Icon={undefined}
						name={t("voiceDefault")}
						onChoose={() => onSelect(null)}
					/>
				</ChoiceList>
			)}
			{engines.map((engine) => (
				<div key={engine.id}>
					<RowHeading>{engine.name}</RowHeading>
					<ChoiceList>
						{engine.voices.map((voice) => {
							const choice = { engine: engine.id, voice: voice.id, speed };
							const chosen = selected?.engine === engine.id && selected.voice === voice.id;
							return (
								<ChoiceRow
									current={onSelect !== undefined && chosen}
									data={{ "data-voice-row": voice.id }}
									end={mark(onSelect !== undefined && chosen)}
									Icon={undefined}
									key={voice.id}
									name={voice.name}
									onChoose={() => {
										onSelect?.(choice);
										playSample(from, choice, sampleLanguage);
									}}
								/>
							);
						})}
					</ChoiceList>
				</div>
			))}
		</div>
	);
}
