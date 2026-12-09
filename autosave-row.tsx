// A text setting that saves itself, as p4's instructions editor does (no Save): 800 ms after the last keystroke, on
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
	const [text, setText] = useState(value);
	const [saved, setSaved] = useState(false);
	const [invalid, setInvalid] = useState<string | undefined>(undefined);
	// What the store holds as far as this field knows: a text equal to it has nothing to save.
	const stored = useRef(value);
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
		const why = check?.(next);
		setInvalid(why);
		if (why !== undefined) return;
		action.run(async (ctx) => {
			await save(next, ctx);
			stored.current = next;
			setSaved(true);
			// A secret's field clears once stored; another shows the value as stored, unless the person typed on since.
			if (secret) setText("");
			else if (normalize(latest.current) === next) setText(next);
		});
	}, [save, check, normalize, secret, action]);
	// Leaving the page or the screen: what was typed since the last save is saved.
	useEffect(() => commit, [commit]);
	if (save === undefined) return <ValueRow data={data} label={label} value={value} />;
	const status = action.pending ? t("saving") : saved && action.error === undefined && invalid === undefined ? t("saved") : "";
	return (
		<div
			onBlur={() => {
				editing.current = false;
				commit();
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
					if (!secret) timer.current = setTimeout(commit, SAVE_AFTER);
				}}
				onSubmit={commit}
				placeholder={placeholder}
				secret={secret}
				value={text}
			/>
			{invalid === undefined && action.error === undefined ? null : <ErrorLine text={invalid ?? action.error} />}
		</div>
	);
}
