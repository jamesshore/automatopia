// Copyright Titanium I.T. LLC. License granted under terms of "The MIT License."

interface NarrowedProcess {
	platform: string;
	arch: string;
	version: string;
}

export interface NulledPlatformOptions {
	os?: string;
	arch?: string;
	nodeVersion?: string;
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
	 * @param {string} [options.nodeVersion="v22.0.0"] The simulated Node.js version.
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

	/** @returns the Node.js version (equivalent to `process.version`). */
	get nodeVersion(): string {
		return this.#process.version;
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
