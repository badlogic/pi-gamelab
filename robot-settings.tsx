// The robot's Settings part (its thing's Settings face, opened from the lab's Settings, What is here): the robot's
// name, the child's name and age, the language, the hosts a game may load from. Its voice is the lab's Speech service's
// (`robot-voice.tsx`). Each row applies at once (a text on Save or Enter); read only without Configure.

import { Stack } from "@earendil-works/elanor-react";
import { type Context, checkValue } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	type Held,
	PickRow,
	RowList,
	type ThingSettingsProps,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { type RobotKind, SOURCES_MAX, SourceHost } from "./contract.ts";
import { AutosaveRow } from "./autosave-row.tsx";
import { messages } from "./plugin.ts";
import type { Configure } from "./robot-held.ts";

/** The languages a lab offers (the speech server speaks and hears them). */
export const LANGUAGES = [
	{ value: "de", label: "Deutsch" },
	{ value: "en", label: "English" },
	{ value: "fr", label: "Français" },
	{ value: "it", label: "Italiano" },
	{ value: "es", label: "Español" },
] as const;

/** What the Settings part reads: the robot's settings (Play gives them). */
export const SETTINGS_READ = ["settings"] as const;

/** The robot's Settings part. */
export function RobotSettings({
	held,
	readOnly,
}: ThingSettingsProps<typeof RobotKind, typeof SETTINGS_READ>) {
	const configure = readOnly ? undefined : held.can.configure;
	return <Rows configure={configure} held={held} />;
}

/** The robot's settings as rows, each applying at once through `configure` (none: read only). */
function Rows({
	held,
	configure,
}: {
	readonly held: Held<typeof RobotKind.contract, typeof SETTINGS_READ>;
	readonly configure: Configure | undefined;
}) {
	const { t } = useMessages(messages);
	const { settings } = held.data;
	const action = useAction(held);
	// Picks apply at once (`set`; a pick while the one before is out goes too: `overlap`, the latest wins); a text saves
	// itself (`save`, through its row).
	const set = configure === undefined ? undefined : (changes: Parameters<Configure["setSettings"]>[0]) =>
		action.overlap((ctx) => configure.setSettings(changes, ctx));
	const save =
		configure === undefined
			? undefined
			: (changes: Parameters<Configure["setSettings"]>[0], ctx: Context) => configure.setSettings(changes, ctx);
	return (
		<Stack gap="xxSmall">
			<RowList data={{ "data-robot-settings": "" }}>
				<AutosaveRow label={t("robot")} of={configure} save={save && ((robot, ctx) => save({ robot }, ctx))} value={settings.robot} />
				<AutosaveRow label={t("child")} of={configure} save={save && ((child, ctx) => save({ child }, ctx))} value={settings.child} />
				<AutosaveRow
					of={configure}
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
				<AutosaveRow
					of={configure}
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
		</Stack>
	);
}

/** The hosts a sources text names (by commas, spaces or lines), lower case. */
function hostsOf(text: string): string[] {
	return text
		.split(/[\s,]+/)
		.map((host) => host.trim().toLowerCase())
		.filter((host) => host !== "");
}
