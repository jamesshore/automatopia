// Copyright Titanium I.T. LLC. License granted under terms of "The MIT License."
import * as ensure from "../util/ensure.ts";
import { ANY_TYPE } from "../util/ensure.ts";
import Clock from "../infrastructure/clock.ts";
import OutputTracker from "../infrastructure/low_level/output_tracker.ts";
import FileSystem from "../infrastructure/file_system.ts";
import EventEmitter from "node:events";
import type { ParserOptionsSpec } from "../infrastructure/command_line.ts";

export interface CommandLineOptionsSpec {
	[optionLongName: string]: ParserOptionsSpec[string] & {
		description?: string;
		tasks?: readonly string[];
	};
}

const TASK_EVENT = "task";
const ACTION = {
	START: "start",
	END: "end",
} as const;

export interface NulledTasksOptions {
	incrementalDir?: string;
	clock?: Clock;
	fileSystem?: FileSystem;
}

export type TaskFunction<T_TaskParameters> = (parms: T_TaskParameters) => void | Promise<void>;

export type TaskOutput =
	| { action: typeof ACTION.START, task: string, timestamp: number }
	| { action: typeof ACTION.END, task: string, timestamp: number };

export interface TaskDescription {
	name: string;
	description: string;
	options: Record<string, ParserOptionsSpec[string] & {
		description?: string;
	}>;
}

export interface ErrorWithFailedTask extends Error {
	failedTask?: string;
}

/**
 * A set of tasks. Each task consists of a name and an associated function. The tasks can be run programmatically or
 * from the command-line.
 */
export default class Tasks<T_TaskParameters> extends EventEmitter<{ task: [TaskOutput] }> {

	readonly #taskFns: Record<string, TaskFunction<T_TaskParameters>>;
	readonly #descriptions: Record<string, string>;
	#options: CommandLineOptionsSpec = {};
	#successSound: string | undefined;
	#failureSound: string | undefined;
	#taskFailureSounds: Record<string, string> = {};
	readonly #incrementalDir: string;
	readonly #clock: Clock;
	readonly #fileSystem: FileSystem;

	/**
	 * Task tracking event.
	 */
	static get TASK_EVENT(): typeof TASK_EVENT {
		return TASK_EVENT;
	}

	/**
	 * An enum for {@link Tasks#track} and the event emitter.
	 * @returns {{START: string, END: string}}
	 */
	static get ACTION(): typeof ACTION {
		return ACTION;
	}

	/**
	 * Factory method.
	 * @param {string} incrementalDir Path to a directory to use for incremental tasks (see
	 *   {@link Tasks#defineIncrementalTask}).
	 * @param {FileSystem} fileSystem The file system that contains `incrementalDir`.
	 * @returns {Tasks} The instance.
	 */
	static create<T_TaskParameters>(args: {
		incrementalDir: string;
		fileSystem: FileSystem;
	}): Tasks<T_TaskParameters> {
		const { incrementalDir, fileSystem } = args;
		ensure.signature(arguments, [{
			incrementalDir: String,
			fileSystem: FileSystem,
		}]);

		return new Tasks<T_TaskParameters>(incrementalDir, Clock.create(), fileSystem);
	}

	/**
	 * Factory method. Creates a Nulled instance that doesn't write to the file system.
	 * @param {string} [incrementalDir="/nulled_incremental_dir"] Path to a directory to use for incremental tasks (see
	 *   {@link Tasks#defineIncrementalTask}).
	 * @param {Clock} [clock] System clock. Defaults to a Nulled instance.
	 * @param {FileSystem} [fileSystem] File system. Defaults to a Nulled instance.
	 * @returns {Tasks} The instance.
	 */
	static createNull<T_TaskParameters>(options?: NulledTasksOptions): Tasks<T_TaskParameters> {
		const {
		incrementalDir = "/nulled_incremental_dir",
		clock = Clock.createNull(),
		fileSystem = FileSystem.createNull(),
		} = options ?? {};
		ensure.signature(arguments, [[ undefined, {
			incrementalDir: [ undefined, String ],
			clock: [ undefined, Clock ],
			fileSystem: [ undefined, FileSystem ],
		}]]);

		return new Tasks<T_TaskParameters>(incrementalDir, clock, fileSystem);
	}

	/** Only for use by tests. (Use a factory method instead.) */
	constructor(
		incrementalDir: string,
		clock: Clock,
		fileSystem: FileSystem,
		taskFns: Record<string, TaskFunction<T_TaskParameters>> = {},
		descriptions: Record<string, string> = {},
	) {
		super();
		this.#taskFns = taskFns;
		this.#descriptions = descriptions;
		this.#incrementalDir = incrementalDir;
		this.#clock = clock;
		this.#fileSystem = fileSystem;
	}

	/**
	 * Track when tasks start and end. Each action is tracked with its task, action, and timestamp.
	 * @returns {OutputTracker} The tracker.
	 * @see Tasks.ACTION
	 */
	track(): OutputTracker<TaskOutput> {
		ensure.signature(arguments, []);

		return new OutputTracker<TaskOutput>(this, TASK_EVENT);
	}

	/**
	 * @returns {CommandLineOptionsSpec} The global option specifications, or an empty object if none have been defined.
	 */
	get globalOptions(): CommandLineOptionsSpec {
		const globalOptions = Object.fromEntries(
			Object.entries(this.#options).filter(([ , spec ]) => spec.tasks === undefined),
		);
		return globalOptions;
	}

	/**
	 * @returns {ParserOptionsSpec} A command-line option specification suitable for {@link CommandLine#parse}.
	 */
	get parserOptionsSpec(): ParserOptionsSpec {
		return Object.fromEntries(
			Object.entries(this.#options).map(([ name, { tasks, description, ...spec } ]) => [ name, spec ]),
		);
	}

	/**
	 * @returns {string | undefined} The global success sound file path, or undefined if none has been configured.
	 */
	get successSound(): string | undefined {
		return this.#successSound;
	}

	/**
	 * @returns {string | undefined} The global failure sound file path, or undefined if none has been configured.
	 */
	get failureSound(): string | undefined {
		return this.#failureSound;
	}

	/**
	 * Get the sound to play if a task fails.
	 * @param {string} taskName The name of the task.
	 * @returns {string | undefined} The failure sound file path for the task. If no task-specific failure sound has
	 *   been defined, falls back to {@link Tasks#failureSound}. If no global failure sound has been configured either,
	 *   returns undefined.
	 * @throws {Error} Throws an error if the task hasn't been defined.
	 */
	failureSoundFor(taskName: string): string | undefined {
		ensure.signature(arguments, [ String ]);
		ensure.that(
			this.hasTask(taskName),
			`Attempted to get failure sound for '${taskName}', but that task hasn't been defined`,
		);

		return this.#taskFailureSounds[taskName] ?? this.#failureSound;
	}

	/**
	 * @returns {boolean} True if sound files have been configured (see {@link Tasks#setSounds}).
	 */
	get hasSounds(): boolean {
		return this.#successSound !== undefined;
	}

	/**
	 * Runs the requested tasks. Each task is run one at a time in the order provided.
	 * @param {string[]} tasksToRun The names of the tasks to run.
	 * @param {parms} parms An arbitrary object to provide to tasks when they run.
	 * @returns {Promise<void>}
	 * @throws {Error} Throws an error, without running any tasks, if any of the task names haven't been defined.
	 */
	async runTasksAsync(tasksToRun: string[], parms: T_TaskParameters): Promise<void> {
		ensure.signature(arguments, [ Array, ANY_TYPE ]);

		const unknownTasks = determineUnknownTasks(this.#taskFns, tasksToRun);
		if (unknownTasks !== "") {
			throw new Error(`Unrecognized task(s): ${unknownTasks}`);
		}

		for (const task of tasksToRun) {
			try {
				this.emit(TASK_EVENT, { task, action: ACTION.START, timestamp: this.#clock.now() });
				await this.#taskFns[task](parms);
				this.emit(TASK_EVENT, { task, action: ACTION.END, timestamp: this.#clock.now() });
			}
			catch (err) {
				ensure.error(err);

				if ((err as ErrorWithFailedTask).failedTask === undefined) (err as ErrorWithFailedTask).failedTask = task;
				throw err;
			}
		}
	}

	/**
	 * Add a task.
	 * @param {string} name The name of the task.
	 * @param {() => void} fn The function to run when the task executes.
	 * @throws {Error} Throws an error if the task name has already been used.
	 */
	defineTask(name: string, fn: TaskFunction<T_TaskParameters>): void {
		ensure.signature(arguments, [ String, Function ]);

		if (this.#taskFns[name] === undefined) this.#taskFns[name] = fn;
		else throw new Error(`Task already defined: ${name}`);
	}

	/**
	 * Add a special task that only runs when `sourceFiles` have changed. When the task finishes without an error, it
	 * writes a special task file to the `incrementalDir` (see {@link Tasks.create}. Whenever the task is supposed to
	 * run, it checks for the existance of that task file, and skips the task if it's newer than all the `sourceFiles`.
	 * @param {string} name The name of the task.
	 * @param {string[]} sourceFiles The files to compare to the task file.
	 * @param {(parms) => void} fn The function to run when the task executes. It will be provided with the `parms`
	 *   variable that was passed into {@link Tasks.runTasksAsync}.
	 * @throws {Error} Throws an error if the task name has already been used.
	 */
	defineIncrementalTask(name: string, sourceFiles: string[], fn: TaskFunction<T_TaskParameters>): void {
		ensure.signature(arguments, [ String, Array, Function ]);

		this.defineTask(name, async (parms) => {
			const taskFile = `${this.#incrementalDir}/${name}.task`;
			if (await this.#fileSystem.isFileNewerThanAllAsync(taskFile, sourceFiles)) return;

			await fn(parms);
			await this.#fileSystem.writeTextFileAsync(taskFile, "ok");
		});
	}

	/**
	 * Add natural-language descriptions to the tasks. You're not required to give every task a description, but every
	 * task you describe must have already been defined.
	 * @param {Object.<name: string, description: string>} namesAndDescriptions An object containing the descriptions,
	 *   where the keys are the task names and the values are the task descriptions.
	 * @throws {Error} Throws error if any of the task names don't exist.
	 */
	setDescriptions(namesAndDescriptions: Record<string, string>): void {
		ensure.signature(arguments, [ Object ]);

		Object.entries(namesAndDescriptions).forEach(([ key, value ]) => {
			ensure.that(
				this.#taskFns[key] !== undefined,
				`Attempted to set description for '${key}', but that task hasn't been defined`,
			);
			ensure.that(
				this.#descriptions[key] === undefined,
				`Attempted to set description for '${key}', but that task already has a description`,
			);

			this.#descriptions[key] = value;
		});
	}

	/**
	 * Set command-line options. An option without a `tasks` field is global; otherwise it applies to the named tasks.
	 * @param {CommandLineOptionsSpec} options Option specifications. Each may include a `description` and a `tasks`
	 *   array of previously defined task names. See {@link CommandLine#parse} for the parser fields.
	 * @throws {Error} Throws an error if options have duplicate short names or name an undefined task.
	 */
	setCommandLineOptions(options: CommandLineOptionsSpec): void {
		ensure.signature(arguments, [ Object ]);
		ensureValidCommandLineOptionsSpec(options);

		const shortNames = new Set<string>();
		Object.values(options).forEach(({ short, tasks }) => {
			if (short !== undefined) {
				if (shortNames.has(short)) throw new Error(`Duplicate short option: ${short}`);
				shortNames.add(short);
			}

			tasks?.forEach(task => {
				ensure.that(this.hasTask(task), `Attempted to set options for '${task}', but that task hasn't been defined`);
			});
		});

		this.#options = options;
	}

	/**
	 * Set sound files. The success and failure files are available from {@link Tasks#successSound} and
	 * {@link Tasks#failureSound}; task-specific failure files are available from {@link Tasks#failureSoundFor}.
	 * @param {object} sounds Paths to the sound files.
	 * @param {string} sounds.success Path to the success sound file.
	 * @param {string} sounds.failure Path to the failure sound file used for tasks without an override.
	 * @param {Object.<string, string>} [sounds.taskFailure] Failure sound file paths keyed by task name. These override
	 *   `failure` for the named tasks.
	 * @throws {Error} Throws an error if a task-specific failure sound names an undefined task.
	 */
	setSounds(sounds: { success: string; failure: string; taskFailure?: Record<string, string> }): void {
		ensure.signature(arguments, [{ success: String, failure: String, taskFailure: [ undefined, Object ] }]);
		Object.entries(sounds.taskFailure ?? {}).forEach(([ task, filename ]) => {
			ensure.type(filename, String, `sounds.taskFailure["${task}"]`);
			ensure.that(this.hasTask(task), `Attempted to set sounds for '${task}', but that task hasn't been defined`);
		});

		this.#successSound = sounds.success;
		this.#failureSound = sounds.failure;
		this.#taskFailureSounds = sounds.taskFailure ?? {};
	}

	/**
	 * Provides a list of all defined tasks with their descriptions (empty string when none) and task-specific options
	 * (empty object when none). Global options are available from {@link Tasks#globalOptions}.
	 * @returns {TaskDescription[]} Each task in the order it was added.
	 */
	listTasks(): TaskDescription[] {
		ensure.signature(arguments, []);

		return Object.keys(this.#taskFns).map(name => {
			const description = this.#descriptions[name] ?? "";
			const options: CommandLineOptionsSpec = {};
			Object.entries(this.#options).forEach(([ optionName, { tasks, ...spec } ]) => {
				if (tasks?.includes(name)) options[optionName] = spec;
			});

			return {
				name,
				description,
				options,
			};
		});
	}

	/**
	 * Checks if a task has been defined.
	 * @param {string} name The name of the task to check.
	 * @returns {boolean} True if the task has been defined.
	 */
	hasTask(name: string): boolean {
		ensure.signature(arguments, [ String ]);

		return this.#taskFns[name] !== undefined;
	}

	/**
	 * Creates a new Tasks instance with the current and reserved command-line options, keeping everything else the same.
	 * @param {CommandLineOptionsSpec} reservedOptions Options to add to the new instance.
	 * @returns {Tasks} The new instance.
	 * @throws {Error} Throws an error if reserved options collide with existing options.
	 */
	withReservedOptions(reservedOptions: CommandLineOptionsSpec): Tasks<T_TaskParameters> {
		ensure.signature(arguments, [ Object ]);
		ensureValidCommandLineOptionsSpec(reservedOptions);
		ensureNoCollisions(reservedOptions, this.#options);

		const tasks = new Tasks<T_TaskParameters>(
			this.#incrementalDir, this.#clock, this.#fileSystem, { ...this.#taskFns }, { ...this.#descriptions },
		);
		tasks.#options = { ...this.#options, ...reservedOptions };
		tasks.#successSound = this.#successSound;
		tasks.#failureSound = this.#failureSound;
		tasks.#taskFailureSounds = { ...this.#taskFailureSounds };
		return tasks;

		function ensureNoCollisions(reservedOptions: CommandLineOptionsSpec, options: CommandLineOptionsSpec) {
			const reservedNames = new Set(Object.keys(reservedOptions));
			const reservedShortNames = new Set(
				Object.values(reservedOptions).map(spec => spec.short).filter(short => short !== undefined),
			);

			Object.entries(options).forEach(([ name, spec ]) => {
				if (reservedNames.has(name)) throw new Error(`The '--${name}' option is reserved`);
				if (spec.short !== undefined && reservedShortNames.has(spec.short)) {
					throw new Error(`The '-${spec.short}' short option is reserved`);
				}
			});
		}
	}

}

function determineUnknownTasks(taskFns: Record<string, unknown>, tasksToRun: string[]): string {
	return tasksToRun.filter((task) => taskFns[task] === undefined).join(", ");
}

function ensureValidCommandLineOptionsSpec(spec: CommandLineOptionsSpec): void {
	Object.entries(spec).forEach(([ name, option ]) => {
		ensure.type(option, {
			type: String,
			short: [ undefined, String ],
			description: [ undefined, String ],
			tasks: [ undefined, Array ],
			default: [ undefined, Boolean, Array, String ],
			multiple: [ undefined, Boolean ],
		}, `options["${name}"]`);
		ensure.that(option.type === "boolean" || option.type === "string", "Option type must be 'boolean' or 'string'");
		option.tasks?.forEach((task, i) => ensure.type(task, String, `options["${name}"].tasks[${i}]`));

		if (option.type === "boolean") {
			ensure.type(option.default, [ undefined, Boolean ], `options["${name}"].default`);
			if ("multiple" in option) ensure.type(option.multiple, undefined, `options["${name}"].multiple`);
		}
		else if (option.type === "string") {
			ensure.type(option.multiple, [ undefined, Boolean ], `options["${name}"].multiple`);
			if (option.multiple) {
				ensure.type(option.default, [ undefined, Array ], `options["${name}"].default`);
				option.default?.forEach((value, i) => ensure.type(value, String, `options["${name}"].default[${i}]`));
			}
			else {
				ensure.type(option.default, [ undefined, String ], `options["${name}"].default`);
			}
		}
		else {
			ensure.unreachable("We already checked that option.type must be 'boolean' or 'string'");
		}
	});
}
