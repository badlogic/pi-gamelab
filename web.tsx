// The game lab on the page: the lab workspace kind's look and make form (the child's name and
// age, the language); the Robot's and the Speech service's Settings parts and the Speech service's make form; the
// lab's app (the robot for the child, the transcript and games for the parent, deciding on the chrome); its texts.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
	appView,
	CloudIcon,
	InputRow,
	type MakeProps,
	PickRow,
	PluginTexts,
	RowList,
	SmartToyIcon,
	thingPage,
	useMakeState,
	useMessages,
	workspacePage,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { LabApp, Lab, RobotKind, SpeechKind } from "./contract.ts";
import { LabAppView } from "./lab-app.tsx";
import { LAB_SETTINGS, labRoute } from "./lab-route.ts";
import { CATALOG } from "./messages.ts";
import { gamelabPlugin, messages } from "./plugin.ts";
import { LANGUAGES, RobotSettings, SETTINGS_READ as ROBOT_SETTINGS_READ } from "./robot-settings.tsx";
import { SETTINGS_READ as SPEECH_SETTINGS_READ, SpeechMake, SpeechSettings } from "./speech-parts.tsx";

export default defineFacet((_host, self) => {
	self.contribute(PluginTexts, [
		{
			locale: "de",
			plugins: {
				[gamelabPlugin.name]: {
					title: CATALOG.de.app,
					description: "Kinder erfinden im Gespräch mit einem Roboter Spiele. Eltern können mitlesen und die Spiele verwalten.",
				},
			},
		},
	]);
	workspacePage(self, Lab, { title: messages.message("lab"), icon: SmartToyIcon, make: { component: LabMake } });
	thingPage(self, RobotKind, {
		title: messages.message("labThing"),
		icon: SmartToyIcon,
		views: [],
		settings: { component: RobotSettings, read: ROBOT_SETTINGS_READ },
	});
	thingPage(self, SpeechKind, {
		title: messages.message("speech"),
		icon: CloudIcon,
		views: [],
		make: { component: SpeechMake },
		settings: { component: SpeechSettings, read: SPEECH_SETTINGS_READ },
	});
	appView(self, {
		id: LabApp,
		title: messages.message("app"),
		icon: SmartToyIcon,
		component: LabAppView,
		route: labRoute,
		// The lab's Settings face (the lab's, a thing's opened from it) shows in the app at `~settings`.
		settingsPiece: LAB_SETTINGS,
		// The app decides on the chrome (`useChrome`): none for the child, the chrome and the switcher out for a parent.
		chrome: "app",
	});
	self.contribute(Translations, messages.translations);
});

/** A new lab's make form: the child's name, their age (optional), the language the robot speaks. */
function LabMake({ onState }: MakeProps<{ child: string; age?: number; language?: string }>) {
	const { t } = useMessages(messages);
	const [child, setChild] = useState("");
	const [age, setAge] = useState("");
	const [language, setLanguage] = useState<(typeof LANGUAGES)[number]["value"]>("de");
	const ageOk = age === "" || (/^\d{1,2}$/.test(age) && Number(age) <= 18);
	useMakeState(
		onState,
		() =>
			child.trim() === ""
				? { kind: "missing", line: t("child") }
				: !ageOk
					? { kind: "missing", line: t("age") }
					: {
							kind: "ready",
							input: { child: child.trim(), ...(age === "" ? {} : { age: Number(age) }), language },
						},
		[child, age, ageOk, language, t],
	);
	return (
		<RowList data={{ "data-lab-make": "" }}>
			<InputRow label={t("child")} onChange={setChild} value={child} />
			<InputRow label={t("age")} onChange={setAge} value={age} />
			<PickRow label={t("language")} onPick={setLanguage} options={LANGUAGES} value={language} />
		</RowList>
	);
}
