// The child's screen: the robot (a round face with two glowing eyes, following the voice's state), what the child said
// last, the games as big buttons; a game shown (`showing`: the robot's agent opened it, or the child tapped it) fills
// the screen with the same robot, small, as the button back. The voice (p2's voice pipeline, `voice/engine.ts`) starts
// with the screen; where the browser holds the audio back until a gesture, the child's first touch anywhere lets it
// play. What the child says goes to the robot's session as their message, the robot's answers are spoken in the lab's
// voice, and talking over the robot stops it. The microphone button, beside the robot over a game too, turns the
// microphone off while the child talks to someone else or to the game. Where the robot has no voice (no Voice mode plugin,
// or not set up), it is a quiet face with the games, the microphone never asked for. The screen fills the device's (`fullscreen.ts`).
// A parent looking "as the child" gets a button back to the parent view.

import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import { type Context, reportError, type SessionId } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import {
	type Action,
	ErrorLine,
	type Held,
	NotAvailable,
	useAction,
	useHeld,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useMainConversation } from "@earendil-works/pi-roam/v1/web/sessions";
import { Button } from "@earendil-works/elanor-react";
import {
	memo,
	type ReactNode,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useReducer,
	useRef,
	useState,
} from "react";
import type { GameId, GameRow, LabSettings } from "./contract.ts";
import { useFullscreen } from "./fullscreen.ts";
import { GameFrame } from "./game-frame.tsx";
import styles from "./lab.module.css";
import { messages } from "./plugin.ts";
import type { Play, RobotHeld } from "./robot-held.ts";
import { type VoiceChat, VoiceEngine, type VoicePhase } from "./voice/engine.ts";
import { useVoiceState } from "./voice-state.ts";


/**
 * What the child's screen gets: the robot (`held`) as Play gives it (`play`); `onParent`, a parent's way back to the
 * parent view.
 */
type KidProps = { readonly held: RobotHeld; readonly play: Play; readonly onParent?: () => void };

/** The child's screen of the robot: its session's main conversation found first, once the session is there. */
export function KidView(props: KidProps) {
	useFullscreen("[data-parent-back]");
	const session = props.held.data.session ?? null;
	return session === null ? <KidScreen {...props} conversation={undefined} session={null} /> : <KidOfSession {...props} session={session} />;
}

/**
 * The child's screen once the robot's session is there: its main conversation, as the session's agent names it (none
 * while it loads; where it can't be had, said above the screen: Not available as a neutral note, a failure in its
 * words).
 */
function KidOfSession(props: KidProps & { readonly session: SessionId }) {
	const main = useMainConversation(props.session);
	const said =
		main.kind === "unavailable" ? <NotAvailable /> : main.kind === "failed" ? <ErrorLine text={main.error} /> : null;
	return <KidScreen {...props} conversation={main.kind === "ready" ? main.main : undefined} said={said} />;
}

/**
 * The child's screen, following the conversation `conversation` of `session` (none while either is unknown): the voice
 * (its own component: the voice's updates redraw only it), the shelf and the game shown.
 */
function KidScreen({
	held,
	play,
	onParent,
	session,
	conversation,
	said,
}: KidProps & {
	readonly session: SessionId | null;
	readonly conversation: ConversationKey | undefined;
	/** Why the session's conversation can't be followed, where it can't. */
	readonly said?: ReactNode;
}) {
	const { t } = useMessages(messages);
	const { settings, games } = held.data;
	const showing = held.data.showing ?? null;
	const shown = showing === null ? undefined : games.rows.find((row) => row.game === showing);
	const updated = useUpdated(showing, shown?.updatedAt);
	// A pick while the last one is out goes too (`overlap`), as each tap did before; the robot shows the latest one asked
	// (its `show`).
	const { overlap } = useAction(play);
	const show = useCallback(
		(game: GameId | null) =>
			void overlap((ctx) => play.show({ game }, ctx)).then((shown) => {
				if (shown.kind === "failed") reportError("gamelab: show", shown.error);
			}),
		[play, overlap],
	);
	return (
		<div className={styles.kid} data-kid="">
			{onParent === undefined ? null : (
				<Button className={styles.parentBack} data-parent-back="" hierarchy="secondary" onClick={onParent}>
					{t("viewAsParent")}
				</Button>
			)}
			{said}
			<Voice
				back={showing === null ? undefined : { onBack: () => show(null), updated }}
				main={session === null || conversation === undefined ? undefined : { session, conversation }}
				play={play}
				settings={settings}
			/>
			<div className={styles.shelf} data-shelf="">
				{games.rows.map((game) => (
					<GameButton game={game} key={game.game} onShow={show} />
				))}
			</div>
			{showing === null ? null : (
				<div className={styles.player} data-player={showing}>
					<GameFrame game={showing} player={play} revision={shown?.updatedAt} title={shown?.title ?? ""} />
				</div>
			)}
		</div>
	);
}

/**
 * The voice: the robot's face, what was said last and the voice's state, and over a game shown (`back`) the small robot
 * button back to the face, showing the voice's state as the face does; redrawn at each of the voice's updates.
 */
function Voice({
	play,
	main,
	settings,
	back,
}: {
	readonly play: Play;
	readonly main: { readonly session: SessionId; readonly conversation: ConversationKey } | undefined;
	readonly settings: LabSettings;
	/** A game shown: the button back to the robot, glowing once when the robot just changed the game (`updated`). */
	readonly back?: { readonly onBack: () => void; readonly updated: boolean };
}) {
	const voice = useVoice(play, main, settings);
	const { engine, silent } = voice;
	// Off, the robot doesn't listen: its face and words say so; what it does meanwhile (building, talking) shows as ever.
	const deaf = engine.muted && (voice.phase === "listening" || voice.phase === "talking");
	const state = deaf ? "inactive" : faceState(voice.phase);
	return (
		<>
			<Avatar className={styles.face} data={{ "data-face": state }} label={settings.robot} onTap={voice.tap} state={state} />
			<div className={styles.said} data-said="">
				{engine.saying ?? engine.heard ?? ""}
			</div>
			<div className={styles.state} data-phase={voice.phase} data-silent={silent ? "" : undefined}>
				{silent ? "" : kidWord(settings.language, deaf ? "micOff" : voice.phase === "off" ? "tapToWake" : phaseText(voice.phase))}
			</div>
			{engine.error === undefined ? null : <div className={styles.error}>{engine.error}</div>}
			{back === undefined ? null : (
				<Avatar
					className={styles.back}
					data={{ "data-close-game": "", "data-updated": back.updated ? "" : undefined }}
					label={kidWord(settings.language, "back")}
					onTap={back.onBack}
					state={state}
				/>
			)}
			{engine.running ? (
				<MicButton
					beside={back !== undefined}
					label={kidWord(settings.language, "microphone")}
					muted={engine.muted}
					onToggle={() => engine.setMuted(!engine.muted)}
				/>
			) : null}
		</>
	);
}

/** The microphone's switch: in the screen's corner, beside the robot button over a game (`beside`); struck through when off. */
function MicButton({
	muted,
	beside,
	label,
	onToggle,
}: {
	readonly muted: boolean;
	readonly beside: boolean;
	readonly label: string;
	readonly onToggle: () => void;
}) {
	return (
		<button
			aria-label={label}
			aria-pressed={!muted}
			className={styles.mic}
			data-beside={beside ? "" : undefined}
			data-mic={muted ? "off" : "on"}
			onClick={onToggle}
			// The press leaves the focus in the game: its keys go on working.
			onMouseDown={(event) => event.preventDefault()}
			type="button"
		>
			<svg aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="2" viewBox="0 0 24 24">
				<rect height="11" rx="3" width="6" x="9" y="3" />
				<path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
				{muted ? <path d="M4 3l16 18" /> : null}
			</svg>
		</button>
	);
}

/** A game on the shelf: a big button showing it; redrawn only when its row changes. */
const GameButton = memo(function GameButton({
	game,
	onShow,
}: {
	readonly game: GameRow;
	readonly onShow: (game: GameId) => void;
}) {
	return (
		<button className={styles.game} data-game-button={game.game} onClick={() => onShow(game.game)} type="button">
			<span>{game.emoji}</span>
			<span>{game.title}</span>
		</button>
	);
});

/** Whether the game shown was changed a moment ago (its revision moved while it stayed shown): the button flashes. */
function useUpdated(game: GameId | null, revision: number | undefined): boolean {
	const last = useRef<{ game: GameId | null; revision: number | undefined }>({ game, revision });
	const [flash, setFlash] = useState(false);
	useEffect(() => {
		const before = last.current;
		last.current = { game, revision };
		if (game === null || before.game !== game || before.revision === undefined || before.revision === revision) return;
		setFlash(true);
		const timer = setTimeout(() => setFlash(false), 1500);
		return () => clearTimeout(timer);
	}, [game, revision]);
	return flash;
}

/** The words the child reads: in the robot's language (the lab's), whatever the device's. */
const KID_WORDS: Readonly<Record<string, Readonly<Record<KidWord, string>>>> = {
	de: {
		tapToWake: "Tipp mich an, dann wache ich auf",
		listening: "Ich höre zu",
		hearing: "Ich höre dich",
		thinking: "Ich denke nach",
		working: "Ich baue",
		speaking: "Ich spreche",
		sleeping: "Ich schlafe",
		voiceError: "Ich kann dich gerade nicht hören",
		back: "Zurück zum Roboter",
		micOff: "Mein Mikrofon ist aus",
		microphone: "Mikrofon",
	},
	en: {
		tapToWake: "Tap me to wake me up",
		listening: "I'm listening",
		hearing: "I hear you",
		thinking: "Let me think",
		working: "I'm building",
		speaking: "I'm talking",
		sleeping: "I'm asleep",
		voiceError: "I can't hear you right now",
		back: "Back to the robot",
		micOff: "My microphone is off",
		microphone: "Microphone",
	},
};

type KidWord =
	| "tapToWake"
	| "listening"
	| "hearing"
	| "thinking"
	| "working"
	| "speaking"
	| "sleeping"
	| "voiceError"
	| "back"
	| "micOff"
	| "microphone";

/** `word` in the lab's language (English for one without words here). */
function kidWord(language: string | undefined, word: KidWord): string {
	return (KID_WORDS[language ?? "en"] ?? KID_WORDS.en!)[word];
}

/** What the robot shows: the voice's phases as its colours and motions (`.avatar`). */
type AvatarState = "inactive" | "listening" | "hearing" | "thinking" | "speaking" | "tool" | "error";

/** The robot's state for a voice phase. */
function faceState(phase: VoicePhase): AvatarState {
	switch (phase) {
		case "listening":
		case "talking":
			return "listening";
		case "hearing":
			return "hearing";
		case "thinking":
		case "preparing":
			return "thinking";
		case "working":
			return "tool";
		case "speaking":
			return "speaking";
		case "error":
			return "error";
		case "off":
		case "connecting":
			return "inactive";
	}
}

/** The words under the face for a phase. */
function phaseText(phase: Exclude<VoicePhase, "off">): Exclude<KidWord, "tapToWake" | "back" | "micOff" | "microphone"> {
	switch (phase) {
		case "listening":
		case "talking":
			return "listening";
		case "hearing":
			return "hearing";
		case "thinking":
		case "preparing":
		case "connecting":
			return "thinking";
		case "working":
			return "working";
		case "speaking":
			return "speaking";
		case "error":
			return "voiceError";
	}
}

/** The robot (`.avatar`, its size the caller's class's): its two eyes, following the voice's state. */
function Avatar({
	state,
	className,
	label,
	onTap,
	data,
}: {
	readonly state: AvatarState;
	readonly className: string;
	readonly label: string;
	readonly onTap: () => void;
	readonly data?: Readonly<Record<`data-${string}`, string | undefined>>;
}) {
	return (
		<button aria-label={label} className={`${styles.avatar} ${className}`} data-state={state} onClick={onTap} type="button" {...data}>
			<span className={styles.eyes}>
				<span />
				<span />
			</span>
		</button>
	);
}

/** The voice: the engine of this robot's room, following its session's main conversation. */
function useVoice(
	play: Play,
	main: { readonly session: SessionId; readonly conversation: ConversationKey } | undefined,
	settings: LabSettings,
) {
	const [, changed] = useReducer((count: number) => count + 1, 0);
	const hold = useHeld(AgentConversation, main, NO_READ);
	const feed = hold.kind === "ready" ? hold.held : undefined;
	// The conversation's calls (sends, stops, the view's watch) may be out together, a send while one is out included
	// (`overlap`, as the composer's), of the feed; the room's address is the robot's, of `play`.
	const { overlap: run } = useAction(feed);
	const { overlap: room } = useAction(play);
	// What the engine reads when it acts (after the commit): the latest feed, settings and runs.
	const now = useRef({ feed, settings, run, room });
	useLayoutEffect(() => {
		now.current = { feed, settings, run, room };
	});
	const engine = useMemo(
		() =>
			new VoiceEngine(
				{ address: async () => (await valueOf(now.current.room, (ctx) => play.voiceUrl({}, ctx))).url },
				() => chatOf(now.current.feed, now.current.settings, now.current.run),
				changed,
				() => true,
			),
		[play],
	);
	const silent = useVoiceState(play, engine.unset) !== "ready";
	// The voice starts with the child's screen, where the robot has one: no tap to wake it. Where the browser holds the audio back until a gesture
	// (its autoplay rule), the engine says so and the child's first touch anywhere lets it play.
	useEffect(() => {
		if (silent) return;
		// Started a turn later: a mount taken back at once (StrictMode's replay) never starts a second microphone.
		const starting = setTimeout(() => void engine.start());
		const touched = () => {
			if (engine.audioBlocked) engine.unblock();
		};
		addEventListener("pointerdown", touched);
		return () => {
			clearTimeout(starting);
			removeEventListener("pointerdown", touched);
			engine.stop();
		};
	}, [engine, silent]);
	useEffect(() => engine.rebind(), [engine, feed]);
	// Another language: the room is told as it is joined.
	const spoken = useRef(settings.language);
	useEffect(() => {
		if (spoken.current === settings.language) return;
		spoken.current = settings.language;
		engine.rejoin();
	}, [engine, settings.language]);
	return {
		engine,
		/** The robot has no voice here: it neither hears nor speaks, and says nothing about it. */
		silent,
		phase: engine.phase,
		/** A tap on the face: wakes the voice, lets blocked audio play, or stops the robot talking. */
		tap: () => {
			if (silent) return;
			if (!engine.running) void engine.start();
			else if (engine.audioBlocked) engine.unblock();
			else if (engine.reading) engine.interrupt();
		},
	};
}

/** What the voice reads of the conversation through its hold: nothing (it follows `view` itself, through Read). */
const NO_READ = [] as const;

/**
 * The conversation as the voice uses it: its view (Read), sending as the child (Send), stopping the robot (Stop), each
 * call through `run`.
 */
function chatOf(
	feed: Held<typeof AgentConversation> | undefined,
	settings: LabSettings,
	run: Action["overlap"],
): VoiceChat | undefined {
	const view = feed?.can.read?.view;
	const send = feed?.can.send?.submit;
	const stop = feed?.can.stop?.abort;
	if (view === undefined || send === undefined) return undefined;
	return {
		// The feed's `view` is Durable's conversation view, sent as `unknown()` (no schema).
		view: view as VoiceChat["view"],
		chatMode: false,
		agentName: settings.robot,
		run,
		// What the child says while the robot works reaches it at its next step, as a press of Send does.
		send: (text, requestId) => valueOf(run, (ctx) => send({ parts: [text], whenBusy: "steer", requestId }, ctx)),
		stop: async () => {
			if (stop !== undefined) await valueOf(run, (ctx) => stop(ctx));
			return { restored: [] };
		},
	};
}

/** `call`'s value through `run`; its refusal rejects with its words (the engine reports it, or tries again). */
async function valueOf<T>(run: Action["overlap"], call: (ctx: Context) => Promise<T>): Promise<T> {
	const result = await run(call);
	if (result.kind === "failed") throw new Error(result.error);
	return result.value;
}
