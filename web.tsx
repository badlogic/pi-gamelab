// The game lab on the page: the lab workspace kind's look and make form (the child's name and age, the language, the
// robot's name, the speech service's address and token); the Robot's and the Speech service's Settings parts; the
// lab's app (the robot for the child, the transcript and games for the parent, deciding on the chrome); its texts.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, CloudIcon, PluginTexts, SmartToyIcon, thingPage, workspacePage } from "@earendil-works/pi-roam/v1/web";
import { LabApp, Lab, RobotKind, SpeechKind } from "./contract.ts";
import { LabAppView } from "./lab-app.tsx";
import { LabMake } from "./lab-make.tsx";
import { LAB_SETTINGS, labRoute } from "./lab-route.ts";
import { CATALOG } from "./messages.ts";
import { gamelabPlugin, messages } from "./plugin.ts";
import { RobotSettings, SETTINGS_READ as ROBOT_SETTINGS_READ } from "./robot-settings.tsx";
import { SETTINGS_READ as SPEECH_SETTINGS_READ, SpeechSettings } from "./speech-parts.tsx";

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
