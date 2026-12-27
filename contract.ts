// The game lab's names, as data every facet imports: the lab workspace kind (`demo.gamelab.lab`, opening with the lab's
// app), its fixed Robot thing (`demo.gamelab.robot`: the robot's settings, its session, and the games: self-contained
// HTML pages the robot's agent makes and edits), the app, and the routes a game and the voice room are reached by; and
// the two sets the agents get their tools from: Robot tools (a lab is made with its own) and Game lab tools (one each
// in Pi). The robot speaks and hears through the Speech service that applies at its lab, the voice plugin's
// (`badlogic-voice`).

import {
	admin,
	arr,
	bool,
	type Brand,
	editor,
	EpochMs,
	type IdOf,
	int,
	listOf,
	method,
	num,
	nul,
	obj,
	opt,
	participant,
	SessionId,
	type Static,
	str,
	union,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { toolSwitches } from "@earendil-works/pi-roam/v1/harness";
import { ModelChoiceOrNull } from "@earendil-works/pi-roam/v1/sessions";
import { gamelabPlugin, messages } from "./plugin.ts";

/** A game's id in its lab. */
export type GameId = Brand<string, "demo.gamelab.game">;
export const GameId = str<GameId>({ min: 1, max: 64, pattern: "^[A-Za-z0-9_-]+$" });

/** A language the robot speaks: the speech service's ISO 639-1 code ("de", "en"). */
export const Language = str({ min: 2, max: 3, pattern: "^[a-z]{2,3}$" });

/** A host a game may load from: a bare host name ("cdn.jsdelivr.net"), no scheme or path. */
export const SourceHost = str({ min: 1, max: 253, pattern: "^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$" });

/** The hosts a new lab's games may load from (Mario: libraries and assets from CDNs; nothing goes out). */
export const DEFAULT_SOURCES = ["cdn.jsdelivr.net", "unpkg.com", "cdnjs.cloudflare.com"] as const;

/** The most hosts a lab allows: a CSP header line stays a few KB. */
export const SOURCES_MAX = 50;

/** The largest game: one HTML page the agent writes through a tool call, under the link's 1 MiB frame. */
export const GAME_MAX = 512 * 1024;

/** The most error lines kept per game: what the agent reads to fix it (a game failing in a loop would grow forever). */
export const ERRORS_MAX = 20;

/** One error line a game reported. */
export const ErrorLine = str({ max: 2000 });

/** A robot's name. */
export const RobotName = str({ min: 1, max: 40 });

/** The one engine there is: a robot's voice names it, as when labs had speech servers with several. */
export const ENGINE = "supertonic";

/** A voice of the speech service: its engine, a voice id of it, and the speed. */
export const VoiceChoice = obj({
	engine: str({ min: 1, max: 64, pattern: "^[A-Za-z0-9_-]+$" }),
	voice: str({ min: 1, max: 64, pattern: "^[A-Za-z0-9_-]+$" }),
	speed: num({ min: 0.5, max: 2 }),
});
export type VoiceChoice = Static<typeof VoiceChoice>;

/** The robot's settings, the parent's. `age` 0: not given. */
export const LabSettings = obj({
	robot: RobotName,
	child: str({ min: 1, max: 60 }),
	age: int({ min: 0, max: 18 }),
	language: Language,
	voice: union([VoiceChoice, nul()]),
	sources: arr(SourceHost, { max: SOURCES_MAX }),
});
export type LabSettings = Static<typeof LabSettings>;

/** A game as lists show it (its page is read with `readGame`, played through `gameUrl`). */
export const GameRow = obj({
	game: GameId,
	title: str(),
	emoji: str(),
	hidden: bool(),
	/** Its page's length in characters. */
	size: int(),
	updatedAt: EpochMs,
	/** Whether a change can be undone (the page before the last change is kept). */
	undo: bool(),
});
export type GameRow = Static<typeof GameRow>;

/** A title and an emoji, as people and the agent give them. */
const Title = str({ min: 1, max: 80 });
const Emoji = str({ min: 1, max: 16 });

/** The speech service's engines and voices (its `GET /voices`, the parts the lab reads). */
export const Voices = obj({
	engines: arr(
		obj({
			id: str(),
			name: str(),
			voices: arr(obj({ id: str(), name: str() })),
			languages: arr(obj({ id: str(), name: str() })),
		}),
	),
	default: obj({ engine: str(), voice: str() }),
});
export type Voices = Static<typeof Voices>;

/** The lab's app: the robot for a child, the transcript and games for a parent. */
export const LabApp = gamelabPlugin.app("app");

/**
 * A game lab: opens with its app; made with its Robot (its settings from the input, the rest the defaults), its Robot
 * rules, its own Robot tools (the games' alone: `LAB_ROBOT_TOOLS_OFF`), its coding tools off, and, only where no Speech
 * service (the voice plugin's) applies, one of its own; its session after. Agents make one at Admin: it shapes the
 * robot's agent.
 */
export const Lab = gamelabPlugin.workspace("lab", {
	leaf: false,
	make: { atLeast: { people: editor, agents: admin } },
	input: obj({
		child: str({ min: 1, max: 60 }),
		age: opt(int({ min: 0, max: 18 })),
		language: opt(Language),
		model: opt(ModelChoiceOrNull),
		robot: opt(RobotName),
		voice: opt(union([VoiceChoice, nul()])),
		sources: opt(arr(SourceHost, { max: SOURCES_MAX })),
	}),
	showsThings: true,
});

/** The lab's robot: its settings, its session, its games. One per lab, fixed (made with it). */
export const RobotKind = gamelabPlugin.thing("robot", {
	version: 1,
	// Agents make none by itself: disabling one at a place below its lab asks Admin of them.
	placeAtLeast: { people: editor, agents: admin },
	state: {
		settings: LabSettings,
		/** The robot's session (made right after the lab); null until it is. */
		session: union([SessionId, nul()]),
		games: listOf(GameRow),
		/** The game the child's screen shows now; null: the robot. */
		showing: union([GameId, nul()]),
	},
	methods: {
		/** Loads the next page of games into `games`. */
		more: method(),
		/** A page of games, the last changed first: those changed before `before` (none: the newest). */
		gamesPage: method(
			obj({ before: opt(EpochMs) }),
			obj({ rows: arr(GameRow), more: bool() }),
		),
		/** Shows a game on the child's screen, or the robot again (null). */
		show: method(obj({ game: union([GameId, nul()]) })),
		/** A single-use address of the game's page for this sign-in (an iframe's `src`). */
		gameUrl: method(obj({ game: GameId }), obj({ url: str() })),
		/** A single-use address of the lab's voice room for this sign-in. */
		voiceUrl: method(obj({}), obj({ url: str() })),
		/** Error lines a running game reported (the newest kept, at most `ERRORS_MAX`). */
		reportErrors: method(obj({ game: GameId, errors: arr(ErrorLine, { min: 1, max: ERRORS_MAX }) })),
		/** Makes a game (no `game`) or replaces one's page whole; answers its id. */
		saveGame: method(
			obj({ game: opt(GameId), title: Title, emoji: Emoji, html: str({ min: 1, max: GAME_MAX }) }),
			obj({ game: GameId }),
		),
		/** Replaces `oldText` (found exactly once) by `newText` in a game's page; answers its new size. */
		editGame: method(
			obj({ game: GameId, oldText: str({ min: 1, max: GAME_MAX }), newText: str({ max: GAME_MAX }) }),
			obj({ size: int() }),
		),
		/** A game's page. */
		readGame: method(obj({ game: GameId }), obj({ title: str(), emoji: str(), html: str() })),
		/** Puts a game's page back as it was before its last change. */
		undoGame: method(obj({ game: GameId })),
		/** The error lines a game reported since it was last opened. */
		gameErrors: method(obj({ game: GameId }), obj({ errors: arr(str()) })),
		/** Changes some settings, the others kept. */
		setSettings: method(
			obj({
				robot: opt(RobotName),
				child: opt(str({ min: 1, max: 60 })),
				age: opt(int({ min: 0, max: 18 })),
				language: opt(Language),
				voice: opt(union([VoiceChoice, nul()])),
				sources: opt(arr(SourceHost, { max: SOURCES_MAX })),
			}),
		),
		renameGame: method(obj({ game: GameId, title: Title, emoji: opt(Emoji) })),
		hideGame: method(obj({ game: GameId, hidden: bool() })),
		removeGame: method(obj({ game: GameId })),
		/** The speech service's voices, null while none is reachable. */
		voices: method(obj({}), union([Voices, nul()])),
	},
	ticks: {
		play: {
			label: messages.message("tickPlay"),
			gives: ["settings", "session", "games", "gamesPage", "showing", "more", "show", "gameUrl", "voiceUrl", "reportErrors"],
			atLeast: viewer,
		},
		build: {
			label: messages.message("tickBuild"),
			gives: ["play", "saveGame", "editGame", "readGame", "undoGame", "gameErrors"],
			atLeast: { people: editor, agents: participant },
		},
		// Agents at Admin: the settings shape the robot's agent (a setup agent configures, the robot's own doesn't).
		configure: {
			label: messages.message("tickConfigure"),
			gives: ["build", "setSettings", "renameGame", "hideGame", "removeGame", "voices"],
			atLeast: { people: editor, agents: admin },
		},
	},
	input: obj({
		robot: RobotName,
		child: str({ min: 1, max: 60 }),
		age: int({ min: 0, max: 18 }),
		language: Language,
		voice: union([VoiceChoice, nul()]),
		sources: arr(SourceHost, { max: SOURCES_MAX }),
		/** The model the lab's session starts with; null: the nearest session defaults'. */
		model: ModelChoiceOrNull,
	}),
});
export type RobotId = IdOf<typeof RobotKind>;

export const RobotId = str<RobotId>();

/**
 * The speech service each lab had of its own (an sts-server's address and token) until the robot took the one that
 * applies at its lab, the voice plugin's (`SpeechKind` of `badlogic-voice`). A lab was made with it fixed, and Pi Roam
 * deletes no fixed thing, so the kind stays, in a version with nothing in it: no member and no tick, so it is given to
 * nobody and nobody sees it. `retired.ts` drops what they stored. No new one is made.
 */
export const RetiredSpeechKind = gamelabPlugin.thing("speech", { version: 2, ticks: {} });

/** The set of agents' tools over them, seeded in Pi: retired the same way. */
export const RetiredToolsKind = gamelabPlugin.thing("speech-tools", { version: 2, ticks: {} });

/**
 * The switches of the agents' tools over a lab's robot, in the order Settings shows them: the games', then the robot's
 * settings'. Each is the last part of its tool's name (`demo__gamelab__robot__make`).
 */
export const ROBOT_SWITCHES = [
	"list",
	"read",
	"make",
	"rewrite",
	"edit",
	"undo",
	"open",
	"close",
	"errors",
	"settings",
	"configure",
	"voices",
] as const;

/**
 * The robot tools: which of the tools over a lab's robot a place's agents have. A lab is made with its own, so its robot
 * makes games also where nothing comes down from above; Pi's are a setup agent's. What they may do with a robot stays
 * the robot's: its Play, Make games and Configure.
 */
export const RobotToolsKind = gamelabPlugin.thing("robot-tools", toolSwitches(ROBOT_SWITCHES, "Robot tools"));

/**
 * What a lab's own robot tools have off: the robot makes games, and neither its settings (its prompt says them) nor its
 * tools are its to change. A parent switches them on in the lab's Settings.
 */
export const LAB_ROBOT_TOOLS_OFF = ["settings", "configure", "voices", "manage"] as const;

/** The switch of the agents' tool over labs (`demo__gamelab__lab__make`). */
export const LAB_SWITCHES = ["make"] as const;

/** The game lab tools: whether a place's agents set labs up. */
export const LabToolsKind = gamelabPlugin.thing("lab-tools", toolSwitches(LAB_SWITCHES, "Game lab tools"));

/** `GET <GAME_PATH>/<workspace>/<lab>/<game>`: a game's page, sandboxed. */
export const GAME_PATH = gamelabPlugin.route("game");

/** `WS <ROOM_PATH>/<workspace>/<lab>`: the lab's voice room, bridged to the room of the speech service that applies there. */
export const ROOM_PATH = gamelabPlugin.route("room");

/**
 * `GET <SAMPLE_PATH>/<workspace>/<robot>?voice&speed&language`: a short sample of a voice as audio/wav, for a reader who
 * configures the robot (Configure).
 */
export const SAMPLE_PATH = gamelabPlugin.route("sample");

/** What a voice's sample says, by the lab's language (English for one without a sentence here). */
export const SAMPLE_TEXT: Readonly<Record<string, string>> = {
	de: "Hallo! Ich bin dein Roboter. Wollen wir zusammen ein Spiel machen?",
	en: "Hi! I'm your robot. Shall we make a game together?",
	fr: "Salut ! Je suis ton robot. On fait un jeu ensemble ?",
	it: "Ciao! Sono il tuo robot. Facciamo un gioco insieme?",
	es: "¡Hola! Soy tu robot. ¿Hacemos un juego juntos?",
};

/** What the page's game frame posts to the lab app: the game's errors (`{ gamelab: "errors", errors }`). */
export const GAME_MESSAGE = "gamelab";
