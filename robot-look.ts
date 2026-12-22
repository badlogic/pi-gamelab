// Subtle deterministic accent and face proportions per robot so multiple labs are easy to tell apart.

/** Accent colours kept distinct from thinking (violet), speaking (pink) and error (red). */
export const ROBOT_ACCENTS = ["cyan", "mint", "lime", "amber", "coral", "blue"] as const;
export type RobotAccent = (typeof ROBOT_ACCENTS)[number];

export type RobotLook = {
	readonly accent: RobotAccent;
	readonly style: {
		readonly "--face-r": string;
		readonly "--eye-w": string;
		readonly "--eye-h": string;
		readonly "--eye-r": string;
		readonly "--eye-gap": string;
	};
};

/** Computes a deterministic accent and bounded face/eye proportions from `seed`. */
export function robotLook(seed = ""): RobotLook {
	const key = seed || "Robo";
	let h = 0x811c9dc5;
	for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193);
	h >>>= 0;
	const pick = (shift: number, min: number, span: number) => min + (((h >>> shift) & 0x1f) / 31) * span;
	return {
		accent: ROBOT_ACCENTS[h % ROBOT_ACCENTS.length]!,
		style: {
			"--face-r": `${pick(4, 42, 8).toFixed(1)}%`,
			"--eye-w": `${pick(9, 0.155, 0.055).toFixed(3)}em`,
			"--eye-h": `${pick(14, 0.215, 0.09).toFixed(3)}em`,
			"--eye-r": `${pick(19, 0.045, 0.045).toFixed(3)}em`,
			"--eye-gap": `${pick(24, 0.09, 0.045).toFixed(3)}em`,
		},
	};
}
