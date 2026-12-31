// A microphone and a voice room that do what a case says, for the child's screen in a page.

/** The room's address. */
export const ROOM = "/stand-in-room";

/** A microphone the case speaks into: `speak` is one frame of sound; how often it was asked for, how many are open. */
export function standInMicrophone(): { speak(): void; asked(): number; open(): number } {
	let asked = 0;
	let open = 0;
	type Processor = { onaudioprocess: ((event: unknown) => void) | null };
	let microphone: Processor | undefined;
	const track = {
		stop: () => void open--, applyConstraints: async () => {}, getSettings: () => ({}),
	};
	const node = { connect: () => {}, disconnect: () => {} };
	Object.defineProperty(navigator, "mediaDevices", {
		configurable: true,
		value: {
			getUserMedia: async () => {
				asked++;
				open++;
				return { getAudioTracks: () => [track], getTracks: () => [track] };
			},
			enumerateDevices: async () => [],
			addEventListener: () => {},
			removeEventListener: () => {},
		},
	});
	const param = () => ({ value: 0 });
	const silent = () => ({
		...node,
		start: () => {},
		frequency: param(),
		Q: param(),
		gain: param(),
		threshold: param(),
		knee: param(),
		ratio: param(),
		attack: param(),
		release: param(),
	});
	Object.assign(globalThis, {
		AudioContext: class {
			state = "running";
			sampleRate = 48_000;
			destination = {};
			onstatechange = null;
			/** It hears the microphone (the other one plays). */
			hears = false;
			createMediaStreamSource() {
				this.hears = true;
				return node;
			}
			createScriptProcessor() {
				const processor = { ...node, onaudioprocess: null };
				if (this.hears) microphone = processor;
				return processor;
			}
			// The playback's chain: made, joined and started, and silent.
			createBiquadFilter = silent;
			createDynamicsCompressor = silent;
			createGain = silent;
			createAnalyser = silent;
			createBufferSource = silent;
			createBuffer = silent;
			async resume() {}
			async close() {}
		},
	});
	const samples = new Float32Array(1024).fill(0.1);
	const event = { inputBuffer: { sampleRate: 48_000, getChannelData: () => samples } };
	return { speak: () => microphone?.onaudioprocess?.(event), asked: () => asked, open: () => open };
}

/** The voice room (`ROOM`): opens, counts the sound frames sent to it; `close` ends it as the server. Other sockets are real. */
export function standInRoom(): { frames: number; close(code: number): void } {
	let current: Room | undefined;
	const sent = { frames: 0, close: (code: number) => current?.onclose?.({ code, reason: "" }) };
	const Real = WebSocket;
	class Room {
		readyState: number = Real.CONNECTING;
		onopen: (() => void) | null = null;
		onclose: ((event: { code: number; reason: string }) => void) | null = null;
		constructor() {
			current = this;
			setTimeout(() => {
				this.readyState = Real.OPEN;
				this.onopen?.();
			});
		}
		send(data: unknown) {
			if (typeof data !== "string") sent.frames++;
		}
		close() {}
	}
	globalThis.WebSocket = new Proxy(Real, {
		construct: (target, args: [string | URL, (string | string[])?]) =>
			String(args[0]).endsWith(ROOM) ? new Room() : new target(...args),
	});
	return sent;
}
