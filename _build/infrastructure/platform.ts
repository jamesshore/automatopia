// Copyright Titanium I.T. LLC. License granted under terms of "The MIT License."

import os from "node:os";

interface NarrowedProcess {
	platform: string;
	arch: string;
	version: string;
}

interface NarrowedOs {
	EOL: string;
	availableParallelism(): number;
}

export interface NulledPlatformOptions {
	os?: string;
	arch?: string;
	nodeVersion?: string;
	eol?: string;
	availableParallelism?: number;
}

/** The operating system running the current process. */
export default class Platform {

	readonly #process: NarrowedProcess;
	readonly #os: NarrowedOs;

	/**
	 * Factory method. Wraps process and OS information.
	 * @returns {Platform} the wrapped platform.
	 */
	static create(): Platform {
		return new Platform(process, os);
	}

	/**
	 * Factory method. Creates a simulated platform.
	 * @param {object} [options] Options for the simulated platform.
	 * @param {string} [options.os="nulled_os"] The simulated operating system name.
	 * @param {string} [options.arch="nulled_architecture"] The simulated processor architecture.
	 * @param {string} [options.nodeVersion="nulled_version"] The simulated Node.js version.
	 * @param {string} [options.eol="\n"] The simulated end-of-line marker.
	 * @param {number} [options.availableParallelism=42] The simulated available parallelism.
	 * @returns {Platform} the simulated platform.
	 */
	static createNull(options?: NulledPlatformOptions): Platform {
		return new Platform(new NullProcess(options), new NullOs(options));
	}

	/** Do not use. (Use a factory method instead.) */
	constructor(proc: NarrowedProcess, osModule: NarrowedOs) {
		this.#process = proc;
		this.#os = osModule;
	}

	/**
	 * @returns the operating system platform (equivalent to `process.platform`).
	 */
	get os(): string {
		return this.#process.platform;
	}

	/**
	 *  @returns the processor architecture (equivalent to `process.arch`).
	 */
	get architecture(): string {
		return this.#process.arch;
	}

	/**
	 *  @returns the Node.js version (equivalent to `process.version`).
	 */
	get nodeVersion(): string {
		return this.#process.version;
	}

	/**
	 *  @returns the operating system end-of-line marker (equivalent to `os.EOL`).
	 */
	get eol(): string {
		return this.#os.EOL;
	}

	/**
	 *  @returns the estimated maximum number of CPU threads to run simultaneously (equivalent to
	 * `os.availableParallelism()`).
	 */
	get availableParallelism(): number {
		return this.#os.availableParallelism();
	}

}

class NullProcess implements NarrowedProcess {
	readonly platform: string;
	readonly arch: string;
	readonly version: string;

	constructor({
		os = "nulled_os",
		arch = "nulled_architecture",
		nodeVersion = "nulled_version",
	}: NulledPlatformOptions = {}) {
		this.platform = os;
		this.arch = arch;
		this.version = nodeVersion;
	}
}

class NullOs implements NarrowedOs {
	readonly EOL: string;
	readonly #availableParallelism: number;

	constructor({
		eol = "\n",
		availableParallelism = 42
	}: NulledPlatformOptions = {}) {
		this.EOL = eol;
		this.#availableParallelism = availableParallelism;
	}

	availableParallelism(): number {
		return this.#availableParallelism;
	}
}
