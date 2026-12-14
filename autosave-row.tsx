// A text setting that saves itself, as pi's instructions editor does (no Save): 800 ms after the last keystroke, on
// Enter and when the field loses the focus (`secret`: only on Enter or leaving it, and the field clears once stored);
// a quiet "Saving…" or "Saved" at its end, a refusal or an invalid value under it with the text kept (the next
// keystroke or leaving tries again). The field follows the stored value while the person isn't editing it.

import { ErrorLine, InputRow, useAction, useMessages, ValueRow } from "@earendil-works/p4/v1/web";
import type { Context } from "@earendil-works/p4/v1";
import { useCallback, useEffect, useRef, useState } from "react";
import { messages } from "./plugin.ts";

/** How long after the last keystroke a field saves. */
const SAVE_AFTER = 800;

/** A text setting: `save` stores a value `check` passes (`check` answers the line saying why not, else `undefined`). */
export function AutosaveRow({
	label,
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
	const action = useAction();
	// Each save counts, a later text's while the last one's save is out too (`overlap`, never busy).
	const run = action.overlap;
	const [text, setText] = useState(value);
	const [saved, setSaved] = useState(false);
	const [invalid, setInvalid] = useState<string | undefined>(undefined);
	// What the store holds as far as this field knows: a text equal to it has nothing to save.
	const stored = useRef(value);
	// The value a save is out for: a commit of the same text while it runs (a blur after Enter) saves nothing again.
	const saving = useRef<string | undefined>(undefined);
	const editing = useRef(false);
	const latest = useRef(text);
	latest.current = text;
	const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	useEffect(() => {
		stored.current = value;
		if (!editing.current) setText(value);
	}, [value]);
	const commit = useCallback(() => {
		clearTimeout(timer.current);
		const next = normalize(latest.current);
		if (save === undefined || (secret && next === "")) return;
		if (next === stored.current) {
			// Nothing to save: the field shows the value as stored ("…/" typed, "…" stored).
			if (!secret) setText(next);
			return;
		}
		if (next === saving.current) return;
		const why = check?.(next);
		setInvalid(why);
		if (why !== undefined) return;
		saving.current = next;
		void run(async (ctx) => {
			await save(next, ctx);
			stored.current = next;
			setSaved(true);
			// A secret's field clears once stored; another shows the value as stored, unless the person typed on since.
			if (secret) setText("");
			else if (normalize(latest.current) === next) setText(next);
		}).then(() => {
			if (saving.current === next) saving.current = undefined;
		});
	}, [save, check, normalize, secret, run]);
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
