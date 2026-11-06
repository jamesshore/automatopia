// Copyright Titanium I.T. LLC. License granted under terms of "The MIT License."

interface NarrowedProcess {
	platform: string;
	arch: string;
}

export interface NulledPlatformOptions {
	os?: string;
	arch?: string;
}

/** The operating system running the current process. */
export default class Platform {

	readonly #process: NarrowedProcess;

	/**
	 * Factory method. Wraps process.platform.
	 * @returns { Process } the wrapped platform.
	 */
	static create(): Platform {
		return new Platform(process);
	}

	/**
	 * Factory method. Creates a simulated wrapper for process.platform.
	 * @param {object} [options] Options for the simulated platform.
	 * @param {string} [options.os="darwin"] The simulated operating system name.
	 * @param {string} [options.arch="arm64"] The simulated processor architecture.
	 * @returns { Process } the simulated platform
	 */
	static createNull(options?: NulledPlatformOptions): Platform {
		return new Platform(new NullProcess(options));
	}

	/** Do not use. (Use a factory method instead.) */
	constructor(proc: NarrowedProcess) {
		this.#process = proc;
	}

	/**
	 * @returns the operating system platform (equivalent to `process.platform`).
	 */
	get os(): string {
		return this.#process.platform;
	}

	/** @returns the processor architecture (equivalent to `process.arch`). */
	get architecture(): string {
		return this.#process.arch;
	}

}

class NullProcess implements NarrowedProcess {
	readonly platform: string;
	readonly arch: string;

	constructor({
		os = "darwin",
		arch = "arm64",
	}: NulledPlatformOptions = {}) {
		this.platform = os;
		this.arch = arch;
	}
}
