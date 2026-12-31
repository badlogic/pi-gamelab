// When the agent's speech is played, as it arrives. Speech that comes faster than it is spoken starts almost at once and
// plays as it comes. Where it comes about as fast or slower (a busy or slow machine), playing each piece as it arrives
// would tear words apart: instead it is held back until some is there, played up to a pause between words or sentences,
// and held back again, longer each time: one clean pause at a border instead of many small ones within words.
//
// Pure: the caller says the time and how long what it scheduled still plays, and schedules what `take` gives.

/** Seconds there before it starts, while it comes fast. */
const START = 0.4;
/** Seconds there before it goes on after it ran dry: the first time, by how much it grows, and the most. */
const FIRST = 1;
const GROWS = 1.8;
const MOST = 4;
/** Seconds of speech in a second, below which it is held back; and from which it isn't any more once it was. */
const FAST = 1.15;
const FAST_AGAIN = 1.5;
/** With less than this left to play, what is there is looked at. */
const LOW = 0.35;
/** Less than this isn't worth playing alone. */
const CRUMB = 0.6;
/** A pause between words, and one between sentences, in seconds. */
const WORDS = 0.06;
const SENTENCES = 0.22;
/** A longer wait for the next piece than this is the server's (it begins anew, or is far enough ahead), not its speed. */
const WAITS = 0.6;

/** A place to stop in what is held: after how many samples, and whether a sentence ends there. */
type Border = { readonly at: number; readonly sentence: boolean };

export class Reserve {
	readonly rate: number;
	#chunks: Float32Array[] = [];
	#held = 0;
	#borders: Border[] = [];
	/** The silence going on at the end of what is held, in samples, and how loud speech is. */
	#silent = 0;
	#loud = 0.02;
	#started = false;
	/** It ran dry and is held back. */
	#stopped = false;
	/** What was given last ended at a border. */
	#clean = true;
	#careful = false;
	#need = FIRST;
	/** Seconds of speech in a second, lately. */
	#speed: number | undefined;
	#arrivals = 0;
	#last: { readonly at: number } | undefined;
	/** How often it ran dry. */
	dry = 0;

	constructor(rate: number) {
		this.rate = rate;
	}

	/** Seconds held back. */
	get held(): number {
		return this.#held / this.rate;
	}

	/** Seconds needed before it goes on, while it is held back for want of more; none while it flows. */
	get waiting(): number | undefined {
		return this.#careful ? this.#need : undefined;
	}

	/** `samples` arrived, at `now` (seconds). */
	push(samples: Float32Array, now: number): void {
		if (this.#last !== undefined) {
			const gap = now - this.#last.at;
			// How fast one piece comes after another: pieces that come at once count with the next one's wait.
			if (gap < WAITS && gap > 0.001) {
				const speed = samples.length / this.rate / gap;
				this.#speed = this.#speed === undefined ? speed : this.#speed + 0.2 * (Math.min(speed, 6) - this.#speed);
				this.#arrivals++;
			}
		}
		this.#last = { at: now };
		this.#listen(samples);
		this.#chunks.push(samples);
		this.#held += samples.length;
	}

	/** The sentence, or the few said in one go, ends with what is held now. */
	border(): void {
		if (this.#held > 0) this.#borders.push({ at: this.#held, sentence: true });
	}

	/** Finds the pauses in `samples`, which come after what is held. */
	#listen(samples: Float32Array): void {
		const step = Math.max(1, Math.round(this.rate / 100));
		for (let from = 0; from < samples.length; from += step) {
			const part = samples.subarray(from, from + step);
			let sum = 0;
			for (const sample of part) sum += sample * sample;
			const rms = Math.sqrt(sum / part.length);
			if (rms > this.#loud) this.#loud += 0.2 * (rms - this.#loud);
			else this.#loud *= 0.9995;
			if (rms >= Math.max(0.003, 0.1 * this.#loud)) {
				this.#silent = 0;
				continue;
			}
			this.#silent += part.length;
			const seconds = this.#silent / this.rate;
			if (seconds < WORDS) continue;
			// The stop stays within the silence: what follows begins with the rest of it.
			const border = { at: this.#held + from + part.length, sentence: seconds >= SENTENCES };
			const before = this.#borders.at(-1);
			if (before !== undefined && border.at - before.at <= step) this.#borders.pop();
			this.#borders.push(border);
		}
	}

	/** Whether it comes fast enough to be played as it comes. */
	#flows(): boolean {
		if (this.#arrivals < 3 || this.#speed === undefined) return !this.#careful;
		if (this.#careful) this.#careful = this.#speed < FAST_AGAIN;
		else this.#careful = this.#speed < FAST;
		return !this.#careful;
	}

	/**
	 * What to play next, after what is scheduled and plays for `left` seconds more; nothing: not now. `more`: more is
	 * coming.
	 */
	take(left: number, more: boolean): Float32Array<ArrayBuffer> | undefined {
		if (this.#held === 0) return undefined;
		if (!more) return this.#give(this.#held, true);
		if (this.#started && left <= 0 && !this.#stopped) {
			this.#stopped = true;
			this.dry++;
			// Dry although it seemed fast: held back from now on.
			this.#careful = true;
			if (this.dry > 1) this.#need = Math.min(MOST, this.#need * GROWS);
		}
		if (this.#flows()) {
			const playing = this.#started && !this.#stopped;
			return playing || this.held >= START ? this.#give(this.#held, false) : undefined;
		}
		if (this.#started && !this.#stopped) {
			// It still plays: at the last moment, on to a border.
			if (left > LOW) return undefined;
			const border = this.#borders.at(-1);
			if (border === undefined) return this.#clean ? undefined : this.#give(this.#held, false);
			if (this.#clean && border.at < CRUMB * this.rate) return undefined;
			return this.#give(border.at, true);
		}
		// Silent: once there is enough up to a border, of a sentence where that is most of it.
		const enough = this.#need * this.rate;
		const last = this.#borders.at(-1);
		if (last !== undefined && last.at >= enough) {
			const sentence = this.#borders.findLast((border) => border.sentence && border.at >= 0.6 * enough);
			return this.#give((sentence ?? last).at, true);
		}
		// No pause in all of it: it can't wait for ever.
		return this.#held >= enough + 3 * this.rate ? this.#give(this.#held, false) : undefined;
	}

	#give(count: number, clean: boolean): Float32Array<ArrayBuffer> {
		const out = new Float32Array(count);
		let at = 0;
		while (at < count) {
			const [first] = this.#chunks;
			if (first === undefined) break;
			const part = first.subarray(0, count - at);
			out.set(part, at);
			at += part.length;
			if (part.length === first.length) this.#chunks.shift();
			else this.#chunks[0] = first.subarray(part.length);
		}
		this.#held -= count;
		this.#borders = this.#borders
			.filter((border) => border.at > count)
			.map((border) => ({ ...border, at: border.at - count }));
		this.#started = true;
		this.#stopped = false;
		this.#clean = clean;
		return out;
	}
}
