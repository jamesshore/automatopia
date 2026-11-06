// Copyright Titanium I.T. LLC. License granted under terms of "The MIT License."

interface NarrowedProcess {
	platform: string;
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
	 * @returns { Process } the simulated platform
	 */
	static createNull({ os = "darwin" }: { os?: string } = {}): Platform {
		return new Platform(new NullProcess(os));
	}

	/** Do not use. (Use a factory method instead.) */
	constructor(proc: NarrowedProcess) {
		this.#process = proc;
	}

	/**
	 * @returns the operating system name (equivalent to `process.platform`).
	 */
	get os(): string {
		return this.#process.platform;
	}

}

class NullProcess implements NarrowedProcess {
	readonly platform: string;

	constructor(os: string) {
		this.platform = os;
	}
}
