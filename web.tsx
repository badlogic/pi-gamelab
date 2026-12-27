// The game lab on the page: the lab workspace kind's look and make form (the child's name and age, the language, the
// robot's name); the Robot's Settings part; the
// switches of the two sets of agents' tools; the lab's app (the robot for the child, the transcript and games for the parent, deciding on the chrome); its texts.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, CheckRow, PluginTexts, SmartToyIcon, thingPage, workspacePage } from "@earendil-works/pi-roam/v1/web";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import {
	LAB_SWITCHES,
	Lab,
	LabApp,
	LabToolsKind,
	ROBOT_SWITCHES,
	RobotKind,
	RobotToolsKind,
} from "./contract.ts";
import { LabAppView } from "./lab-app.tsx";
import { LabMake } from "./lab-make.tsx";
import { LAB_SETTINGS, labRoute } from "./lab-route.ts";
import { CATALOG } from "./messages.ts";
import { gamelabPlugin, messages } from "./plugin.ts";
import { RobotSettings, SETTINGS_READ as ROBOT_SETTINGS_READ } from "./robot-settings.tsx";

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
	switchesPage(self, RobotToolsKind, {
		title: messages.message("robotTools"),
		icon: SmartToyIcon,
		makeRow: CheckRow,
		note: messages.message("robotToolsNote"),
		hiddenLine: messages.message("robotToolsHidden"),
		switches: ROBOT_SWITCHES,
		labels: {
			list: { heading: messages.message("games"), label: messages.message("toolList") },
			read: { label: messages.message("toolRead") },
			make: { label: messages.message("toolMake") },
			rewrite: { label: messages.message("toolRewrite") },
			edit: { label: messages.message("toolEdit") },
			undo: { label: messages.message("toolUndo") },
			open: { label: messages.message("toolOpen") },
			close: { label: messages.message("toolClose") },
			errors: { label: messages.message("toolErrors") },
			settings: { heading: messages.message("toolsRobot"), label: messages.message("toolSettings") },
			configure: { label: messages.message("toolConfigure"), line: messages.message("toolAdmin") },
			voices: { label: messages.message("toolVoices"), line: messages.message("toolAdmin") },
		},
	});
	switchesPage(self, LabToolsKind, {
		title: messages.message("labTools"),
		icon: SmartToyIcon,
		makeRow: CheckRow,
		note: messages.message("labToolsNote"),
		hiddenLine: messages.message("labToolsHidden"),
		switches: LAB_SWITCHES,
		labels: { make: { label: messages.message("toolMakeLab"), line: messages.message("toolAdmin") } },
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
