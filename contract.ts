// The game lab's names, as data every facet imports: the lab workspace kind (`demo.gamelab.lab`, opening with the lab's
// app), its fixed Robot thing (`demo.gamelab.robot`: the robot's settings, its session, and the games: self-contained
// HTML pages the robot's agent makes and edits), the Speech service a Pi's owner makes once (`demo.gamelab.speech`:
// the sts-server's address and token, the token in Secrets), the owner's token staging (`SpeechAttempts`: a make's
// input never holds a secret), the app, and the routes a game and the voice room are reached by.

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
	Server,
	SessionId,
	type Static,
	str,
	union,
	viewer,
	type WithTicks,
} from "@earendil-works/p4/v1";
import { ModelChoiceOrNull } from "@earendil-works/p4/v1/sessions";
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

/** A voice of the speech service: its engine, a voice id of it, and the speed. */
export const VoiceChoice = obj({
	engine: str({ min: 1, max: 64, pattern: "^[A-Za-z0-9_-]+$" }),
	voice: str({ min: 1, max: 64, pattern: "^[A-Za-z0-9_-]+$" }),
	speed: num({ min: 0.5, max: 2 }),
});
export type VoiceChoice = Static<typeof VoiceChoice>;

/** The robot's settings, the parent's. `age` 0: not given. */
export const LabSettings = obj({
	robot: str({ min: 1, max: 40 }),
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

/** A game lab: opens with its app; made with its Robot, its Robot rules and its coding tools off; its session after. */
export const Lab = gamelabPlugin.workspace("lab", {
	leaf: false,
	make: { atLeast: editor, for: "people" },
	input: obj({
		child: str({ min: 1, max: 60 }),
		age: opt(int({ min: 0, max: 18 })),
		language: opt(Language),
		model: opt(ModelChoiceOrNull),
	}),
	showsThings: true,
});

/** The lab's robot: its settings, its session, its games. One per lab, fixed (made with it). */
export const RobotKind = gamelabPlugin.thing("robot", {
	version: 1,
	onePerPlace: true,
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
				robot: opt(str({ min: 1, max: 40 })),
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
		configure: {
			label: messages.message("tickConfigure"),
			for: "people",
			gives: ["build", "setSettings", "renameGame", "hideGame", "removeGame", "voices"],
			atLeast: editor,
		},
	},
	input: obj({
		child: str({ min: 1, max: 60 }),
		age: int({ min: 0, max: 18 }),
		language: Language,
		/** The model the lab's session starts with; null: the nearest session defaults'. */
		model: ModelChoiceOrNull,
	}),
});
export type RobotId = IdOf<typeof RobotKind>;

/** The robot as Play gives it (the child), as Configure gives it (a parent: Play's and Make games' members too). */
export type Play = WithTicks<typeof RobotKind.contract, readonly ["play"]>;
export type Configure = WithTicks<typeof RobotKind.contract, readonly ["configure"]>;
export type SpeechManage = WithTicks<typeof SpeechKind.contract, readonly ["manage"]>;
export const RobotId = str<RobotId>();

/** The speech service (sts-server): its address and whether its token is set (the token never leaves the server). */
export const SpeechKind = gamelabPlugin.thing("speech", {
	version: 1,
	make: { atLeast: admin, for: "people" },
	onePerPlace: true,
	state: { url: str(), tokenSet: bool() },
	methods: {
		setUrl: method(obj({ url: str({ min: 1, max: 500, pattern: "^https?://" }) })),
		/** Replaces the token with the one staged as `attempt` (`SpeechAttempts`). */
		setToken: method(obj({ attempt: str({ min: 1, max: 100 }) })),
		/** The service's voices, null when it doesn't answer. */
		listVoices: method(obj({}), union([Voices, nul()])),
	},
	ticks: {
		read: { label: messages.message("tickRead"), for: "people", gives: ["url", "tokenSet"], atLeast: viewer },
		manage: {
			label: messages.message("tickManage"),
			for: "people",
			gives: ["read", "setUrl", "setToken", "listVoices"],
			atLeast: admin,
		},
	},
	input: obj({ url: str({ min: 1, max: 500, pattern: "^https?://" }), attempt: str({ min: 1, max: 100 }) }),
});

/** The address a new speech service starts with (Mario: prefilled, editable). */
export const DEFAULT_SPEECH_URL = "https://voice.mariozechner.at";

/**
 * The owner's token staging: `stage` keeps a token in the server's memory a short while for the person who staged it
 * and answers a handle, which a Speech service's make or `setToken` redeems once. A make's input is written down, so
 * it never holds the token itself.
 */
export const SpeechAttempts = gamelabPlugin.remote("speech-attempts", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	methods: { stage: method(obj({ token: str({ min: 1, max: 4096 }) }), obj({ attempt: str() })) },
});

/** `GET <GAME_PATH>/<workspace>/<lab>/<game>`: a game's page, sandboxed. */
export const GAME_PATH = gamelabPlugin.route("game");

/** `WS <ROOM_PATH>/<workspace>/<lab>`: the lab's voice room, bridged to the speech service's `/room`. */
export const ROOM_PATH = gamelabPlugin.route("room");

/**
 * `GET <SAMPLE_PATH>/<workspace>/<robot|speech>/<thing>?engine&voice&speed&language`: a short sample of a voice as
 * audio/wav, for a reader who configures the robot (Configure) or manages the speech service (Manage).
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
