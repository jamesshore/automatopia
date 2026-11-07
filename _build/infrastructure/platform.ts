// Copyright Titanium I.T. LLC. License granted under terms of "The MIT License."

import * as ensure from "../util/ensure.ts";
import os from "node:os";

interface NarrowedProcess {
	platform: string;
	arch: string;
	version: string;
}

interface NarrowedOs {
	EOL: string;
	devNull: string;
	availableParallelism(): number;
	homedir(): string;
	hostname(): string;
	tmpdir(): string;
}

export interface NulledPlatformOptions {
	os?: string;
	arch?: string;
	nodeVersion?: string;
	eol?: string;
	availableParallelism?: number;
	devNull?: string;
	homeDir?: string;
	hostname?: string;
	tempDir?: string;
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
		ensure.signature(arguments, []);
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
	 * @param {string} [options.devNull="nulled_dev_null"] The simulated null device path.
	 * @param {string} [options.homeDir="nulled_home_dir"] The simulated home directory path.
	 * @param {string} [options.hostname="nulled_hostname"] The simulated host name.
	 * @param {string} [options.tempDir="nulled_temp_dir"] The simulated temporary directory path.
	 * @returns {Platform} the simulated platform.
	 */
	static createNull(options?: NulledPlatformOptions): Platform {
		ensure.signature(arguments, [[ undefined, {
			os: [ undefined, String ],
			arch: [ undefined, String ],
			nodeVersion: [ undefined, String ],
			eol: [ undefined, String ],
			availableParallelism: [ undefined, Number ],
			devNull: [ undefined, String ],
			homeDir: [ undefined, String ],
			hostname: [ undefined, String ],
			tempDir: [ undefined, String ],
		}]]);

		return new Platform(new ProcessStub(options), new OsStub(options));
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
		ensure.signature(arguments, []);
		return this.#process.platform;
	}

	/**
	 *  @returns the processor architecture (equivalent to `process.arch`).
	 */
	get architecture(): string {
		ensure.signature(arguments, []);
		return this.#process.arch;
	}

	/**
	 *  @returns the Node.js version (equivalent to `process.version`).
	 */
	get nodeVersion(): string {
		ensure.signature(arguments, []);
		return this.#process.version;
	}

	/**
	 *  @returns the operating system end-of-line marker (equivalent to `os.EOL`).
	 */
	get eol(): string {
		ensure.signature(arguments, []);
		return this.#os.EOL;
	}

	/**
	 *  @returns the estimated maximum number of CPU threads to run simultaneously (equivalent to
	 * `os.availableParallelism()`).
	 */
	get availableParallelism(): number {
		ensure.signature(arguments, []);
		return this.#os.availableParallelism();
	}

	/**
	 * @returns the path to the null device (equivalent to `os.devNull`).
	 */
	get devNull(): string {
		ensure.signature(arguments, []);
		return this.#os.devNull;
	}

	/**
	 * @returns the current user's home directory (equivalent to `os.homedir()`).
	 */
	get homeDir(): string {
		ensure.signature(arguments, []);
		return this.#os.homedir();
	}

	/**
	 * @returns the operating system host name (equivalent to `os.hostname()`).
	 */
	get hostname(): string {
		ensure.signature(arguments, []);
		return this.#os.hostname();
	}

	/**
	 * @returns the default temporary directory (equivalent to `os.tmpdir()`).
	 */
	get tempDir(): string {
		ensure.signature(arguments, []);
		return this.#os.tmpdir();
	}

}

class ProcessStub implements NarrowedProcess {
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

class OsStub implements NarrowedOs {
	readonly EOL: string;
	readonly devNull: string;
	readonly #availableParallelism: number;
	readonly #homeDir: string;
	readonly #hostname: string;
	readonly #tempDir: string;

	constructor({
		eol = "\n",
		availableParallelism = 42,
		devNull = "nulled_dev_null",
		homeDir = "nulled_home_dir",
		hostname = "nulled_hostname",
		tempDir = "nulled_temp_dir"
	}: NulledPlatformOptions = {}) {
		this.EOL = eol;
		this.devNull = devNull;
		this.#availableParallelism = availableParallelism;
		this.#homeDir = homeDir;
		this.#hostname = hostname;
		this.#tempDir = tempDir;
	}

	availableParallelism(): number {
		return this.#availableParallelism;
	}

	homedir(): string {
		return this.#homeDir;
	}

	hostname(): string {
		return this.#hostname;
	}

	tmpdir(): string {
		return this.#tempDir;
	}
}
