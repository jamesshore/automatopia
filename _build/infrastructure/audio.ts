// Copyright Titanium I.T. LLC. License granted under terms of "The MIT License."

import * as ensure from "../util/ensure.ts";
import Platform from "./platform.ts";
import Shell from "./shell.ts";
import OutputTracker from "./low_level/output_tracker.ts";
import EventEmitter from "node:events";

const PLAY_EVENT = "play";
const ACTION = {
	START: "start",
	END: "end",
	FAILURE: "end_with_failure",
	FAILURE_IGNORED: "end_with_ignored_failure",
} as const;

export type AudioOutput =
	| { action: typeof ACTION.START, filename: string }
	| { action: typeof ACTION.END, filename: string }
	| { action: typeof ACTION.FAILURE, filename: string }
	| { action: typeof ACTION.FAILURE_IGNORED, filename: string };

/** Plays audio files using the operating system's player. */
export default class Audio {

	readonly #platform: Platform;
	readonly #shell: Pick<Shell, "execAsync">;
	readonly #emitter: EventEmitter;

	/**
	 * An enum for {@link Audio#track}.
	 * @returns {{START: string, END: string, FAILURE: string, FAILURE_IGNORED: string}}
	 */
	static get ACTION(): typeof ACTION {
		return ACTION;
	}

	/**
	 * Factory method. Creates an audio player using the system's playback program.
	 * @returns {Audio} The audio player.
	 */
	static create(): Audio {
		ensure.signature(arguments, []);
		return new Audio(Platform.create(), Shell.createSilent());
	}

	/**
	 * Factory method. Creates a simulated audio player that doesn't actually play audio.
	 * @param {object[]} [options=[]] Simulated playback results. Each playback attempt gets the next result.
	 * @param {boolean} [options.fail=false] Simulate failed playback.
	 * @returns {Audio} The simulated audio player.
	 */
	static createNull(options: { fail?: boolean }[] = []): Audio {
		ensure.signature(arguments, [[ undefined, Array ]]);
		options.forEach((option, i) => ensure.type(option, {
			fail: [ undefined, Boolean ],
		}, `options[${i}]`));

		const shell = Shell.createNull(options.map(({ fail = false }) => ({ code: fail ? 1 : 0 })));
		return new Audio(Platform.createNull(), shell);
	}

	/** For internal use only. (Use a factory method instead.) */
	constructor(platform: Platform, shell: Pick<Shell, "execAsync">) {
		this.#platform = platform;
		this.#shell = shell;
		this.#emitter = new EventEmitter();
	}

	/**
	 * Play a file by shelling out to an OS-specific program.
	 * @param {string} filename The path to the audio file.
	 */
	async playSoundAsync(filename: string): Promise<void> {
		ensure.signature(arguments, [ String ]);

		this.#emitter.emit(PLAY_EVENT, { filename, action: ACTION.START });
		try {
			await this.#runPlayerAsync(filename);
			this.#emitter.emit(PLAY_EVENT, { filename, action: ACTION.END });
		}
		catch (err) {
			this.#emitter.emit(PLAY_EVENT, { filename, action: ACTION.FAILURE });
			throw err;
		}
	}

	/**
	 * Play a file by shelling out to an OS-specific program. Errors are ignored.
	 * @param {string} filename The path to the audio file.
	 */
	async playSoundIgnoringErrorsAsync(filename: string): Promise<void> {
		ensure.signature(arguments, [ String ]);

		this.#emitter.emit(PLAY_EVENT, { filename, action: ACTION.START });
		try {
			await this.#runPlayerAsync(filename);
			this.#emitter.emit(PLAY_EVENT, { filename, action: ACTION.END });
		}
		catch (err) {
			this.#emitter.emit(PLAY_EVENT, { filename, action: ACTION.FAILURE_IGNORED });
		}
	}

	/**
	 * Track when files start and finish playing, including failures. Each action is tracked with its filename and action.
	 * @returns {OutputTracker<AudioOutput>} The output tracker.
	 * @see Audio.ACTION
	 */
	track(): OutputTracker<AudioOutput> {
		ensure.signature(arguments, []);
		return OutputTracker.create<AudioOutput>(this.#emitter, PLAY_EVENT);
	}

	async #runPlayerAsync(filename: string): Promise<void> {
		let exitCode: number | null;
		const [ command, ...args ] = this.#getPlayerCommand(filename);
		try {
			({ code: exitCode } = await this.#shell.execAsync(command, ...args));
		}
		catch (err) {
			throw new Error(`Audio player failed to run: ${command}`, { cause: err });
		}

		if (exitCode !== 0) {
			throw new Error(`Audio player failed with exit code ${exitCode}: ${command} "${args.join('" "')}"`);
		}
	}

	#getPlayerCommand(filename: string): string[] {
		if (this.#platform.os === "darwin"){
			return [ "afplay", filename ];
		}
		else if (this.#platform.os === "win32") {
			return [ "powershell", "-c", `(New-Object Media.SoundPlayer "${filename}").PlaySync();` ];
		}
		else {
			return [ "aplay", filename ];
		}
	}

}
