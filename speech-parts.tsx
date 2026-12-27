// The robot's voice in the parent's Robot tab: the Speech service that applies at the lab (the voice plugin's: Global's,
// or a nearer one). One living in the lab shows its own Settings part; one from above says whether the robot can speak,
// and while it isn't set up who can do it: an Admin of Global gets the way to it, everyone else reads who to ask.

import type { ThingListRow, WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ActionRow,
	RowHeading,
	RowList,
	RowNote,
	ThingPart,
	useHeld,
	useLinks,
	useMessages,
	useThings,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { SpeechAt, type SpeechId, SpeechKind, VoiceService } from "badlogic-voice/contract";
import { useMemo } from "react";
import { messages } from "./plugin.ts";

/** What the part reads of the service, and of voice mode: whether the reader may set it up. */
const STATE_READ = ["setup"] as const;
const MANAGE_READ = ["manage"] as const;
const NO_PARAMS = {};

/** The robot's voice at lab `lab`. */
export function LabSpeech({ lab }: { readonly lab: WorkspaceId }) {
	const { t } = useMessages(messages);
	const speeches = useThings(lab, { kind: SpeechKind });
	if (speeches.kind !== "ready") return null;
	// The nearest that applies: the last one shown here.
	const nearest = speeches.rows.findLast((row) => !row.hidden);
	return (
		<>
			<RowHeading>{t("voice")}</RowHeading>
			{nearest === undefined ? (
				<RowNote data={{ "data-lab-speech": "none" }}>{t("speechNone")}</RowNote>
			) : nearest.from === null ? (
				<ThingPart part="Settings" thing={nearest.thing} workspace={lab} />
			) : (
				<FromAbove lab={lab} row={nearest} />
			)}
		</>
	);
}

/** One that comes down to the lab. */
function FromAbove({ lab, row }: { readonly lab: WorkspaceId; readonly row: ThingListRow }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const params = useMemo(() => ({ workspace: lab, speech: row.thing as SpeechId }), [lab, row.thing]);
	const service = useHeld(SpeechAt, params, STATE_READ);
	const voice = useHeld(VoiceService, NO_PARAMS, MANAGE_READ);
	if (service.kind !== "ready") return null;
	const { setup } = service.held.data;
	if (setup === "ready")
		return (
			<RowList data={{ "data-lab-speech": "ready" }}>
				<ValueRow label={t("speech")} value={t("speechReady")} />
			</RowList>
		);
	const going = setup === "starting" || setup === "downloading";
	const manage = voice.kind === "ready" && voice.held.data.manage;
	return (
		<>
			<RowList data={{ "data-lab-speech": setup }}>
				<ValueRow label={t("speech")} value={t(going ? "speechGoing" : "speechUnset")} />
				{manage && !going && row.from !== null ? (
					<ActionRow
						data={{ "data-lab-speech-set-up": "" }}
						href={links.href({ kind: "thing", workspace: row.from, thing: row.thing }, { kind: "settings" })}
						label={t("speechSetUp")}
					/>
				) : null}
			</RowList>
			{manage || going ? null : <RowNote>{t("speechAsk")}</RowNote>}
		</>
	);
}
