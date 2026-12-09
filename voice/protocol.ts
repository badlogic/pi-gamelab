// The voice room's wire, as the page speaks it: p2's voice plugin's protocol (apps/p2/plugins/voice/protocol.ts),
// the parts the browser uses. The room is the speech service's (sts-server `/room`), bridged by the lab's server.

/** What the page sends the room as text (p2's voice protocol; the lab's bridge drops anything else). */
export type RoomCommand =
	| { type: "reset" }
	| { type: "vad"; silence: number }
	| { type: "config"; engine?: string; voice?: string; speed?: number; language?: string }
	| { type: "speak"; id: string; text: string }
	| { type: "cancel"; id?: string };

/** The longest text one speech request synthesizes. */
export const MAX_SPEAK_TEXT = 2000;

/** A batch of the browser's voice diagnostics (p2 sent it to its server; the lab keeps it in the console). */
export type LogBatch = { client: string; events: { t: number; message: string }[] };
export const MAX_LOG_EVENTS = 100;
export const MAX_LOG_MESSAGE = 500;

export type RoomMember = { id: string; name: string; role: "owner" | "guest"; connections: number };

/** What the room sends as text (the service's `rooms.py`; p2's bridge adds nothing). */
export type RoomEvent =
	| {
			type: "welcome";
			room: string;
			you: RoomMember & { connectionId: string };
			members: RoomMember[];
			/** `speed` is null until the owner set one (the engine's default). */
			tts: { engine: string; voice: string; speed: number | null; language?: string };
			current: { id: string; engine: string; voice: string; sampleRate: number } | null;
			micSampleRate: number;
	  }
	| { type: "member_joined" | "member_updated" | "member_left"; member: RoomMember }
	| { type: "config"; engine: string; voice: string; speed: number | null; language?: string }
	| { type: "speak_ack"; id: string; duplicate: boolean }
	/** This connection's pause was set (from its next utterance on). */
	| { type: "vad"; silence: number }
	| { type: "tts_start"; id: string; engine: string; voice: string; sampleRate: number; language?: string }
	| { type: "tts_done"; id: string; cancelled: boolean }
	| { type: "tts_error"; id: string; code: string; message: string }
	| { type: "talking"; participant: string; on: boolean }
	| { type: "speech_start" }
	| { type: "speech_end" }
	| { type: "final"; text: string; ms: number }
	/** The utterance in progress so far, decoded (never after its final; absent from older services). */
	| { type: "interim"; text: string; ms: number }
	| { type: "error"; code: string; message: string; id?: string };

/** Binary frames of the room: agent speech (ID = utterance, rate from `tts_start`), or a person's microphone. */
export const AGENT_AUDIO = 1;
export const HUMAN_AUDIO = 2;
/** The sample rate of relayed microphones. */
export const HUMAN_RATE = 16000;

/**
 * A binary room frame: kind (byte 0), ID length n (byte 1), the ID (ASCII), a zero byte if 2 + n is odd, then PCM16LE
 * mono. The PCM is copied out (a buffer of its own, at offset 0).
 */
export function parseRoomFrame(frame: Uint8Array): { kind: number; id: string; pcm: Uint8Array } | undefined {
	const kind = frame[0];
	const length = frame[1];
	if (kind === undefined || length === undefined) return undefined;
	const offset = 2 + length + ((2 + length) & 1);
	if (frame.byteLength < offset) return undefined;
	let id = "";
	for (let index = 2; index < 2 + length; index++) id += String.fromCharCode(frame[index] ?? 0);
	return { kind, id, pcm: frame.slice(offset) };
}

