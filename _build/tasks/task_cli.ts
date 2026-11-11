// Copyright Titanium I.T. LLC. License granted under terms of "The MIT License."

import * as ensure from "../util/ensure.ts";
import CommandLine, { type CommandLineOptions } from "../infrastructure/command_line.ts";
import ConsoleOutput from "../infrastructure/console_output.ts";
import Colors from "../infrastructure/colors.ts";
import Clock from "../infrastructure/clock.ts";
import Audio from "../infrastructure/audio.ts";
import Tasks, { type CommandLineOptionsSpec, type ErrorWithFailedTask, type TaskOutput } from "./tasks.ts";
import TaskError from "./task_error.ts";

const ACTION = {
	START: "start",
	END: "end",
} as const;

const CLI_FAILURE = "__CLI__";
const BUILD_FAILURE = "__BUILD__";
const RESERVED_OPTIONS = {
	help: { type: "boolean", short: "h", description: "Show help" },
	debug: { type: "boolean", description: "Show extra details, including error stack traces" },
} as const;
const RESERVED_SOUND_OPTIONS = {
	mute: { type: "boolean", description: "Don't play sounds" },
} as const;

type HelpRow = { label: string; description: string };

/**
 * A command-line interface (CLI) for running tasks.
 * @see Tasks
 */
export default class TaskCli {

	readonly #commandLine: CommandLine;
	readonly #stdout: ConsoleOutput;
	readonly #clock: Clock;
	readonly #audio: Audio;

	/**
	 * An enum for {@link TaskCli#track}.
	 * @returns {{START: string, END: string}}
	 */
	static get ACTION(): typeof ACTION {
		return ACTION;
	}

	/**
	 * {@link TaskCli#runAsync} returns the name of the task that failed (when a failure occurs). If no tasks are run,
	 * for example if help is requested or an invalid task is specified, this magic string is returned.
	 */
	static get CLI_FAILURE(): typeof CLI_FAILURE {
		return CLI_FAILURE;
	}

	/**
	 * {@link TaskCli#runAsync} returns the name of the task that failed (when a failure occurs). If the build fails
	 * outside of running a task, this magic string is returned.
	 */
	static get BUILD_FAILURE(): typeof BUILD_FAILURE {
		return BUILD_FAILURE;
	}

	/**
	 * Factory method.
	 * @returns {TaskCli} The instance.
	 */
	static create(): TaskCli {
		ensure.signature(arguments, []);

		return new TaskCli(CommandLine.create(), ConsoleOutput.createStdout(), Clock.create(), Audio.create());
	}

	/** Internal use only. (Use a factory method instead.) */
	constructor(commandLine: CommandLine, stdout: ConsoleOutput, clock: Clock, audio: Audio) {
		this.#commandLine = commandLine;
		this.#stdout = stdout;
		this.#clock = clock;
		this.#audio = audio;
	}

	/**
	 * Interpret command-line arguments, run the build, and display success or failure. "Failure" means the build threw
	 * an exception. To show a prettier failure, without the exception stack trace, throw {@link TaskError} rather than
	 * Error. When the build is complete, plays the success or failure sound configured with {@link Tasks#setSounds}, if
	 * any, unless the --mute option is provided. Sounds are played in the background and ignore any player errors unless
	 * the --debug option is provided.
	 * @param {Tasks} tasks The build tasks.
	 * @param {string} successMessage The message to display when all the tasks are successful.
	 * @param {string} failureMessage The message to display when one of the tasks throws an exception.
	 * @param {(commands, options) => void | Promise<void>} buildFnAsync The build to run. It receives the task names and
	 *   parsed command-line options. If no task names are supplied and a `default` task exists, it receives that task.
	 *   See {@link CommandLine#parse} for option parsing.
	 * @returns {Promise<null|string>} The name of the task that failed, or null if the tasks were all successful.
	 *   Returns {@link TaskCli.CLI_FAILURE} when no tasks are run, such as when help is requested or an invalid task is
	 *   specified. Returns {@link TaskCli.BUILD_FAILURE} when the build throws an exception outside of a task.
	 */
	async runAsync<T_TaskParameters>(
		tasks: Tasks<T_TaskParameters>,
		successMessage: string,
		failureMessage: string,
		buildFnAsync: (commands: string[], options: CommandLineOptions) => void | Promise<void>,
	): Promise<string | null> {
		ensure.signature(arguments, [ Tasks, String, String, Function ]);
		const startTime = this.#clock.now();

		const commandLine = this.#analyzeCommandLine(tasks, failureMessage, startTime);
		if (commandLine === null) return CLI_FAILURE;

		return await this.#executeBuildAsync(
			tasks,
			commandLine.commands,
			commandLine.options,
			successMessage,
			failureMessage,
			startTime,
			buildFnAsync,
		);
	}

	async #executeBuildAsync<T_TaskParameters>(
		tasks: Tasks<T_TaskParameters>,
		commands: string[],
		options: CommandLineOptions,
		successMessage: string,
		failureMessage: string,
		startTime: number,
		buildFnAsync: (commands: string[], options: CommandLineOptions) => void | Promise<void>,
	): Promise<string | null> {
		const stdout = this.#stdout;
		let timings: number[] = [];
		tasks.on(Tasks.TASK_EVENT, writeTaskEvent);

		try {
			await buildFnAsync(commands, options);
			this.#writeSuccess(successMessage, startTime);
			await this.#playSoundAsync(tasks.successSound, options);
			return null;
		}
		catch (err) {
			ensure.error(err);

			const showStack = options.debug === true || !(err instanceof TaskError);
			this.#writeFailure(failureMessage, showStack ? err.stack : err.message, startTime);

			const failedTask = (err as ErrorWithFailedTask).failedTask ?? BUILD_FAILURE;
			const failureSound = failedTask === BUILD_FAILURE ? tasks.failureSound : tasks.failureSoundFor(failedTask);
			await this.#playSoundAsync(failureSound, options);
			return failedTask;
		}
		finally {
			tasks.off(Tasks.TASK_EVENT, writeTaskEvent);
		}

		function writeTaskEvent({ task, action, timestamp }: TaskOutput): void {
			if (options.debug !== true) return;

			if (action === Tasks.ACTION.START) {
				timings.push(timestamp);
				stdout.write(Colors.white.inverse(`start: ${task}\n`));
			}
			else if (action === Tasks.ACTION.END) {
				const elapsedTime = timestamp - timings.pop()!;
				timings = timings.map(startTime => startTime + elapsedTime);
				stdout.write(Colors.white.inverse(`end: ${task} (${(elapsedTime / 1000).toFixed(2)}s)\n`));
			}
			else {
				ensure.unreachable(`Unrecognized action: ${action}`);
			}
		}
	}

	async #playSoundAsync(filename: string | undefined, options: CommandLineOptions): Promise<void> {
		if (filename === undefined || options.mute === true) return;

		if (options.debug !== true) {
			// Sound player is deliberately not 'await'ed so that sounds play in background
			this.#audio.playSoundIgnoringErrorsAsync(filename);
		}
		else {
			try {
				await this.#audio.playSoundAsync(filename);
			}
			catch (err) {
				ensure.error(err);
				this.#stdout.write(
					"\n" +
					Colors.brightYellow.inverse(`   WARNING   `) + "\n" +
					Colors.brightYellow(err.message) + "\n" +
					Colors.yellow("Disable this warning with --mute, removing sounds, or removing --debug option") + "\n"
				);
			}
		}
	}

	#analyzeCommandLine<T>(tasks: Tasks<T>, failureMessage: string, startTime: number) {
		const soundOptions = tasks.hasSounds ? RESERVED_SOUND_OPTIONS : {};
		tasks = tasks.withReservedOptions({ ...RESERVED_OPTIONS, ...soundOptions });

		const parserOptions = tasks.parserOptionsSpec;
		const { commands, options, error } = this.#commandLine.parse(parserOptions);
		if (error !== undefined) {
			this.#writeFailure(failureMessage, error, startTime);
			return null;
		}

		if (commands.length === 0 && tasks.hasTask("default")) commands.push("default");
		const unknownTasks = commands.filter(task => !tasks.hasTask(task));

		if (unknownTasks.length !== 0) {
			this.#writeFailure(failureMessage, `Unknown task(s): ${unknownTasks.join(", ")}`, startTime);
			return null;
		}
		else if (commands.length === 0 || options.help === true) {
			this.#showHelp(tasks);
			return null;
		}
		else {
			return { commands, options };
		}
	}

	#writeSuccess(successMessage: string, elapsedMilliseconds: number): void {
		this.#stdout.write(
			"\n" +
			Colors.brightGreen.inverse(`   ${successMessage}   `) + " " + this.#renderTime(elapsedMilliseconds) + "\n",
		);
	}

	#writeFailure(failureMessage: string, message: string, startTime: number): void {
		this.#stdout.write(
			"\n" +
			Colors.brightRed.inverse(`   ${failureMessage}   `) + " " + this.#renderTime(startTime) + "\n" +
			Colors.brightRed.bold(message) + "\n",
		);
	}

	#renderTime(startTime: number) {
		const elapsedSeconds = (this.#clock.millisecondsSince(startTime) / 1000).toFixed(2);
		return Colors.brightWhite.dim(`(${elapsedSeconds}s)`);
	}

	#showHelp<T>(tasks: Tasks<T>): void {
		this.#showGlobalOptions(tasks);
		this.#showTasks(tasks);
		this.#stdout.write("\n");
	}

	#showGlobalOptions<T>(tasks: Tasks<T>) {
		this.#stdout.write(`\n${Colors.brightWhite.underline("Global options:")}\n`);
		this.#writeHelpRows(this.#optionRows(tasks.globalOptions));
	}

	#showTasks<T>(tasks: Tasks<T>) {
		this.#stdout.write(`\n${Colors.brightWhite.underline("Tasks:")}\n`);

		const rows: HelpRow[] = [];
		tasks.listTasks().forEach(({ name: taskName, description, options }) => {
			rows.push({ label: taskName, description });
			rows.push(...this.#optionRows(options, "  "));
		});

		this.#writeHelpRows(rows);
	}

	#optionRows(options: CommandLineOptionsSpec, indent = ""): HelpRow[] {
		return Object.entries(options)
			.sort(([ name1 ], [ name2 ]) => name1.localeCompare(name2))
			.map(([ name, spec ]) => optionRow(name, spec));

		function optionRow(name: string, spec: CommandLineOptionsSpec[string]): HelpRow {
			const parameter = spec.type === "string" ? "=…" : "";
			const shortName = spec.short ? ` (-${spec.short})` : "";
			return {
				label: `${indent}--${name}${parameter}${shortName}`,
				description: `${indent}${spec.description ?? ""}`
			};
		}
	}

	#writeHelpRows(rows: HelpRow[]) {
		const labelWidth = rows.reduce((max, row) => Math.max(max, row.label.length), 0);
		rows.forEach(({ label, description }) => {
			label = label.padEnd(labelWidth);
			this.#stdout.write(`${Colors.white.bold(label)}  ${description}\n`);
		});
	}

}


