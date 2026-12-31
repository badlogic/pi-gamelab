// The robot's voice in the parent's Robot tab: the lab's own Speech service with its Settings part (the Voice mode
// plugin's: its model and voice), and, while the robot can't hear or speak, one line saying what to do about it.

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { RowHeading, RowNote, ThingPart, useMessages, useThings } from "@earendil-works/pi-roam/v1/web";
import type { VoiceState } from "./contract.ts";
import styles from "./lab.module.css";
import { messages } from "./plugin.ts";
import type { Play } from "./robot-held.ts";
import { useVoiceState } from "./voice-state.ts";

/** The Voice mode plugin's Speech service kind, by its name: nothing of that plugin's code is imported. */
const SPEECH_KIND = { name: "badlogic.voice.speech" } as NonNullable<Parameters<typeof useThings>[1]>["kind"];

/** The line for each state in which the robot has no voice. */
const LINES = {
	going: "voiceGoing",
	unset: "voiceUnset",
	none: "voiceNone",
	missing: "voiceMissing",
} as const satisfies Record<Exclude<VoiceState, "ready">, string>;

/** The voice of lab `lab`'s robot, held as `play`. */
export function RobotVoice({ lab, play }: { readonly lab: WorkspaceId; readonly play: Play }) {
	const { t } = useMessages(messages);
	const state = useVoiceState(play);
	const speeches = useThings(lab, { kind: SPEECH_KIND });
	// Without the plugin its things stay, but show nothing.
	const own =
		state !== undefined && state !== "missing" && speeches.kind === "ready"
			? speeches.rows.find((row) => row.from === null && row.letIn)
			: undefined;
	if (state === undefined || (state === "ready" && own === undefined)) return null;
	return (
		<>
			<div className={own === undefined ? undefined : styles.voiceHeading}>
				<RowHeading>{t("voice")}</RowHeading>
			</div>
			{state === "ready" ? null : <RowNote data={{ "data-robot-voice": state }}>{t(LINES[state])}</RowNote>}
			{own === undefined ? null : <ThingPart part="Settings" thing={own.thing} workspace={lab} />}
		</>
	);
}
