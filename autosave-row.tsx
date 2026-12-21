// A text setting that saves itself, as pi's instructions editor does (no Save): 800 ms after the last keystroke, on
// Enter and when the field loses the focus (`secret`: only on Enter or leaving it, and the field clears once stored);
// a quiet "Saving…" or "Saved" at its end, a refusal or an invalid value under it with the text kept (the next
// keystroke or leaving tries again). The field follows the stored value while the person isn't editing it.

import { ErrorLine, InputRow, type Owned, useAction, useMessages, ValueRow } from "@earendil-works/pi-roam/v1/web";
import type { Context } from "@earendil-works/pi-roam/v1";
import { useCallback, useEffect, useRef, useState } from "react";
import { messages } from "./plugin.ts";

/** How long after the last keystroke a field saves. */
const SAVE_AFTER = 800;

/** A text setting: `save` stores a value `check` passes (`check` answers the line saying why not, else `undefined`). */
export function AutosaveRow({
	label,
	of,
	value,
	save,
	check,
	normalize = (text) => text.trim(),
	secret = false,
	description,
	placeholder,
	data,
}: {
	readonly label: string;
	/** The object `save` writes to (a tick of it): while a save is out, the page keeps it held. */
	readonly of?: Owned;
	/** The stored value (a secret's: `""`, the field starting empty). */
	readonly value: string;
	/** Stores `text`; `undefined`: read only. */
	readonly save: ((text: string, ctx: Context) => Promise<unknown>) | undefined;
	readonly check?: (text: string) => string | undefined;
	/** The value as stored for what the person typed (the field shows it once saved): trimmed by default. */
	readonly normalize?: (text: string) => string;
	readonly secret?: boolean;
	readonly description?: string;
	readonly placeholder?: string;
	readonly data?: Record<`data-${string}`, string>;
}) {
	const { t } = useMessages(messages);
	const action = useAction(of);
	// Each save counts, a later text's while the last one's save is out too (`overlap`, never busy).
	const { overlap } = action;
	const [text, setText] = useState(value);
	const [saved, setSaved] = useState(false);
	const [invalid, setInvalid] = useState<string | undefined>(undefined);
	// What the store holds as far as this field knows: a text equal to it has nothing to save.
	const stored = useRef(value);
	// The newest save out, by its number: a commit of the same text while it runs (a blur after Enter) saves nothing
	// again, and an older save ending never clears a newer one's.
	const saving = useRef<{ readonly n: number; readonly text: string } | undefined>(undefined);
	// How many saves this field started, and the number of the newest one that landed (what `stored` holds).
	const saves = useRef(0);
	const landed = useRef(0);
	const editing = useRef(false);
	const latest = useRef(text);
	latest.current = text;
	const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	useEffect(() => {
		stored.current = value;
		// The field follows the stored value while the person isn't editing and no save is out: an earlier save landing
		// while a newer one is on its way (a revert) never puts its text back in the field.
		if (!editing.current && saving.current === undefined) setText(value);
	}, [value]);
	const commit = useCallback(() => {
		clearTimeout(timer.current);
		const next = normalize(latest.current);
		if (save === undefined || (secret && next === "")) return;
		// What the store holds once the saves out landed: the newest one's text, else what it holds now. A text back to
		// the stored value while another is on its way (a revert) is a save of its own.
		const out = saving.current;
		if (next === (out?.text ?? stored.current)) {
			// Nothing to save: the field shows the value as stored ("…/" typed, "…" stored).
			if (!secret && out === undefined) setText(next);
			return;
		}
		const why = check?.(next);
		setInvalid(why);
		if (why !== undefined) return;
		const mine = { n: ++saves.current, text: next };
		saving.current = mine;
		void overlap(async (ctx) => {
			await save(next, ctx);
			// Only a newer landing says what the store holds: an older save ending after it changes nothing.
			if (mine.n > landed.current) {
				landed.current = mine.n;
				stored.current = next;
			}
			setSaved(true);
			// A secret's field clears once stored; another shows the value as stored, unless the person typed on since.
			if (secret) setText("");
			else if (normalize(latest.current) === next) setText(next);
		}).then(() => {
			if (saving.current === mine) saving.current = undefined;
		});
	}, [save, check, normalize, secret, overlap]);
	// The latest commit, for the timer and for leaving: a parent's new callbacks never commit early.
	const latestCommit = useRef(commit);
	latestCommit.current = commit;
	// Leaving the page or the screen: what was typed since the last save is saved (once, at unmount).
	useEffect(() => () => latestCommit.current(), []);
	if (save === undefined) return <ValueRow data={data} label={label} value={value} />;
	const status = action.pending ? t("saving") : saved && action.error === undefined && invalid === undefined ? t("saved") : "";
	return (
		<div
			onBlur={() => {
				editing.current = false;
				latestCommit.current();
			}}
			onFocus={() => {
				editing.current = true;
			}}
			style={{ display: "contents" }}
		>
			<InputRow
				data={data}
				description={description}
				end={<span data-autosave={action.pending ? "saving" : status === "" ? "" : "saved"} style={{ fontSize: "0.8em", opacity: 0.7, whiteSpace: "nowrap" }}>{status}</span>}
				label={label}
				onChange={(next) => {
					setText(next);
					setSaved(false);
					clearTimeout(timer.current);
					if (!secret) timer.current = setTimeout(() => latestCommit.current(), SAVE_AFTER);
				}}
				onSubmit={() => latestCommit.current()}
				placeholder={placeholder}
				secret={secret}
				value={text}
			/>
			{invalid === undefined && action.error === undefined ? null : <ErrorLine text={invalid ?? action.error} />}
		</div>
	);
}
