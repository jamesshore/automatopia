// Copyright Titanium I.T. LLC. License granted under terms of "The MIT License."
import { assert, describe, it } from "../util/tests.ts";
import * as ensure from "../util/ensure.ts";
import TaskCli from "./task_cli.ts";
import Tasks, { type CommandLineOptionsSpec } from "./tasks.ts";
import CommandLine from "../infrastructure/command_line.ts";
import Colors from "../infrastructure/colors.ts";
import ConsoleOutput from "../infrastructure/console_output.ts";
import Clock from "../infrastructure/clock.ts";
import Audio, { type AudioOutput } from "../infrastructure/audio.ts";
import TaskError from "./task_error.ts";

const IRRELEVANT_FN = () => {};
const ERROR_FN = () => {
	throw new Error("irrelevant_message");
};
const IRRELEVANT_OPTIONS = { irrelevantOptions: true };
const IRRELEVANT_FILENAME = "irrelevant_file";

export default describe(() => {

	describe("running tasks", () => {

		it("provides build with the tasks specified on command line", async () => {
			const { tasks, cli } = createCli({
				args: [ "task1", "task3" ],
			});

			tasks.defineTask("task1", IRRELEVANT_FN);
			tasks.defineTask("task2", IRRELEVANT_FN);
			tasks.defineTask("task3", IRRELEVANT_FN);

			const { taskNames } = await runAsync({ cli, tasks });
			assert.equal(taskNames, [ "task1", "task3" ]);
		});

		it("provides 'default' task if it exists and no tasks provided", async () => {
			const { tasks, cli } = createCli({
				args: [],
			});

			tasks.defineTask("default", IRRELEVANT_FN);

			const { taskNames } = await runAsync({ cli, tasks });
			assert.equal(taskNames, [ "default" ]);
		});

		it("does not provide 'default' task if tasks are provided", async () => {
			const { tasks, cli } = createCli({
				args: [ "my_task" ],
			});

			tasks.defineTask("default", IRRELEVANT_FN);
			tasks.defineTask("my_task", IRRELEVANT_FN);

			const { taskNames } = await runAsync({ cli, tasks });
			assert.equal(taskNames, [ "my_task" ]);
		});

		it("doesn't run build function if no arguments are provided and 'default' task doesn't exist", async () => {
			const { tasks, cli } = createCli({
				args: [],
			});

			const { taskNames } = await runAsync({ cli, tasks });
			assert.isUndefined(taskNames);
		});

		it("returns null if build succeeds", async () => {
			const { tasks, cli } = createCli({});
			tasks.defineTask("default", IRRELEVANT_FN);

			const buildFnAsync = async () => {};
			const { returnValue } = await runAsync({ cli, tasks, failureMessage: "my message", buildFnAsync });

			assert.equal(returnValue, null);
		});

		it("returns magic string if build fails outside of a task", async () => {
			const { tasks, cli } = createCli({});
			tasks.defineTask("default", IRRELEVANT_FN);

			const { returnValue } = await runAsync({ cli, tasks, failureMessage: "my message", buildFnAsync: ERROR_FN });

			assert.equal(returnValue, TaskCli.BUILD_FAILURE);
		});

		it("returns name of failed task if build fails in a task", async () => {
			const { tasks, cli } = createCli({
				args: [ "my_task" ],
			});
			tasks.defineTask("my_task", ERROR_FN);

			const buildFnAsync = async () => {
				await tasks.runTasksAsync([ "my_task" ], IRRELEVANT_OPTIONS);
			};

			const { returnValue } = await runAsync({ cli, tasks, failureMessage: "my message", buildFnAsync });

			assert.equal(returnValue, "my_task");
		});

	});


	describe("command-line options", () => {

		it("provides options specified on the command line to the build", async () => {
			const { tasks, cli } = createCli({
				args: [ "task", "--option1", "--option2=my option" ],
				options: {
					option1: { type: "boolean" },
					option2: { type: "string" },
				},
			});

			tasks.defineTask("task", IRRELEVANT_FN);

			const { taskNames, options } = await runAsync({ cli, tasks });
			assert.equal(taskNames, [ "task" ]);
			assert.equal(options, {
				option1: true,
				option2: "my option",
			});
		});

		it("throws error if option specification is invalid", async () => {
			const { tasks, cli } = createCli({
				options: { option: { type: "boolean", short: "invalid_short_option" } },
			});

			await assert.errorAsync(() => runAsync({ cli, tasks }), /invalid_short_option/);
		});

		it("displays error when command-line options are invalid", async () => {
			const { tasks, cli, stdout } = createCli({ args: [ "task", "--no-such-option" ], options: {} });
			tasks.defineTask("task", IRRELEVANT_FN);

			const { taskNames, returnValue } = await runAsync({ cli, tasks, failureMessage: "my failure message" });

			assert.equal(stdout, [
				"\n" +
				Colors.brightRed.inverse("   my failure message   ") + " " + Colors.brightWhite.dim("(0.00s)") + "\n" +
				Colors.brightRed.bold("Unknown option '--no-such-option'") + "\n",
			]);
			assert.isUndefined(taskNames, "should not have run any tasks");
			assert.equal(returnValue, TaskCli.CLI_FAILURE);
		});

	});


	describe("output", () => {

		it("displays success banner and elapsed time when build completes successfully", async () => {
			const { tasks, cli, stdout, clock } = createCli();
			tasks.defineTask("default", IRRELEVANT_FN);

			const buildFnAsync = async () => {
				await clock.tickAsync(1237);
			};

			const { returnValue } = await runAsync({ cli, tasks, successMessage: "my message", buildFnAsync });

			assert.equal(returnValue, null, "should have no failed task");
			assert.equal(stdout, [
				`\n${Colors.brightGreen.inverse("   my message   ")} ${Colors.brightWhite.dim("(1.24s)")}\n`,
			]);
		});

		it("displays failure banner and elapsed time when build throws exception", async () => {
			const { tasks, cli, stdout, clock } = createCli();
			tasks.defineTask("default", IRRELEVANT_FN);

			const buildFnAsync = async () => {
				await clock.tickAsync(1237);
				throw new Error("my error");
			};

			await runAsync({ cli, tasks, failureMessage: "my message", buildFnAsync });

			assert.includes(stdout[0], "my error");
			assert.includes(stdout[0], " at ", "should contain stack trace");
			assert.includes(stdout[0],
				"\n" +
				Colors.brightRed.inverse("   my message   ") + " " + Colors.brightWhite.dim("(1.24s)") + "\n"
			);
		});

		it("doesn't display stack trace when tasks throw special TaskError", async () => {
			const { tasks, cli, stdout } = createCli();
			tasks.defineTask("default", IRRELEVANT_FN);

			const buildFnAsync = () => {
				throw new TaskError("my_failure");
			};

			await runAsync({ cli, tasks, failureMessage: "my failure message", buildFnAsync });

			assert.equal(stdout, [
				"\n" +
				Colors.brightRed.inverse("   my failure message   ") + " " + Colors.brightWhite.dim("(0.00s)") + "\n" +
				Colors.brightRed.bold("my_failure") + "\n",
			]);
		});

	});


	describe("sounds", () => {

		it("plays success sound when the build succeeds", async () => {
			const { tasks, cli, audio } = createCli();
			tasks.defineTask("default", IRRELEVANT_FN);
			tasks.setSounds({
				success: "success.mp3",
				failure: IRRELEVANT_FILENAME,
			});

			await runAsync({ cli, tasks });

			assert.equal(audio, [
				{ filename: "success.mp3", action: Audio.ACTION.START },
				// no completion event because sound plays in background
			]);
		});

		it("plays generic failure sound when a task fails", async () => {
			const { tasks, cli, audio } = createCli({
				args: [ "error_task" ],
			});
			tasks.defineTask("error_task", ERROR_FN);
			tasks.setSounds({
				success: IRRELEVANT_FILENAME,
				failure: "failure.wav",
			});

			await runAsync({ cli, tasks, buildFnAsync: async () => {
				await tasks.runTasksAsync([ "error_task" ], IRRELEVANT_OPTIONS);
			}});

			assert.equal(audio, [{ filename: "failure.wav", action: Audio.ACTION.START }]);
		});

		it("plays generic failure sound when the build fails outside of a task", async () => {
			const { tasks, cli, audio } = createCli();
			tasks.defineTask("default", IRRELEVANT_FN);
			tasks.setSounds({
				success: IRRELEVANT_FILENAME,
				failure: "failure.wav",
			});

			await runAsync({ cli, tasks, buildFnAsync: ERROR_FN });

			assert.equal(audio, [{ filename: "failure.wav", action: Audio.ACTION.START }]);
		});

		it("plays task-specific failure sound when a task with a custom sound file fails", async () => {
			const { tasks, cli, audio } = createCli({
				args: [ "error_task" ],
			});
			tasks.defineTask("error_task", ERROR_FN);
			tasks.setSounds({
				success: IRRELEVANT_FILENAME,
				failure: IRRELEVANT_FILENAME,
				taskFailure: { error_task: "task_failure.mp3" },
			});

			await runAsync({ cli, tasks, buildFnAsync: async () => {
				await tasks.runTasksAsync([ "error_task" ], IRRELEVANT_OPTIONS);
			}});

			assert.equal(audio, [{ filename: "task_failure.mp3", action: Audio.ACTION.START }]);
		});

		it("doesn't play success sound when --mute option is set", async () => {
			const { tasks, cli, audio } = createCli({
				args: [ "--mute" ],
			});
			tasks.defineTask("default", IRRELEVANT_FN);
			tasks.setSounds({
				success: IRRELEVANT_FILENAME,
				failure: IRRELEVANT_FILENAME,
			});

			const { returnValue } = await runAsync({ cli, tasks });

			assert.equal(returnValue, null, "build should have run");
			assert.equal(audio, []);
		});

		it("doesn't play failure sound when --mute option is set", async () => {
			const { tasks, cli, audio } = createCli({
				args: [ "--mute" ],
			});
			tasks.defineTask("default", IRRELEVANT_FN);
			tasks.setSounds({
				success: IRRELEVANT_FILENAME,
				failure: IRRELEVANT_FILENAME,
			});

			await runAsync({ cli, tasks, buildFnAsync: ERROR_FN });
			assert.equal(audio, []);
		});

		it("doesn't play sounds when displaying help", async () => {
			const { tasks, cli, audio } = createCli({
				args: [ "--help" ],
			});
			tasks.setSounds({
				success: IRRELEVANT_FILENAME,
				failure: IRRELEVANT_FILENAME,
			});

			await runAsync({ cli, tasks });
			assert.equal(audio, []);
		});

		it("doesn't play sounds when given bad command line", async () => {
			const { tasks, cli, audio } = createCli({
				args: [ "--no-such-option" ],
			});
			tasks.defineTask("default", IRRELEVANT_FN);
			tasks.setSounds({
				success: IRRELEVANT_FILENAME,
				failure: IRRELEVANT_FILENAME,
			});

			await runAsync({ cli, tasks });
			assert.equal(audio, []);
		});

		it("ignores errors when playing sounds", async () => {
			const { tasks, cli, audio } = createCli({
				audio: Audio.createNull([ { fail: true } ]),
			});
			tasks.defineTask("default", IRRELEVANT_FN);
			tasks.setSounds({
				success: "success.mp3",
				failure: IRRELEVANT_FILENAME,
			});

			await runAsync({ cli, tasks });
			await waitForSoundToFinishAsync(audio);

			assert.equal(audio, [
				{ filename: "success.mp3", action: Audio.ACTION.START },
				{ filename: "success.mp3", action: Audio.ACTION.FAILURE_IGNORED },
			]);

			async function waitForSoundToFinishAsync(audio: AudioOutput[]): Promise<void> {
				while (audio.at(-1)?.action === Audio.ACTION.START) {
					await new Promise(resolve => setImmediate(resolve));
				}
			}
		});

		it("writes an error message when sounds fail in debug mode (and it doesn't play in background)", async () => {
			const { tasks, cli, audio, stdout } = createCli({
				args: [ "--debug" ],
				audio: Audio.createNull([ { fail: true } ]),
			});
			tasks.defineTask("default", IRRELEVANT_FN);
			tasks.setSounds({
				success: "success.mp3",
				failure: IRRELEVANT_FILENAME,
			});

			const { returnValue } = await runAsync({ cli, tasks });

			assert.equal(returnValue, null, "sound errors shouldn't affect build result");
			assert.equal(stdout.slice(1), [
				"\n" +
				Colors.brightYellow.inverse("   WARNING   ") + "\n" +
				Colors.brightYellow('Audio player failed with exit code 1: aplay "success.mp3"') + "\n" +
				Colors.yellow("Disable this warning with --mute, removing sounds, or removing --debug option") + "\n",
			]);
			assert.equal(audio, [
				{ filename: "success.mp3", action: Audio.ACTION.START },
				{ filename: "success.mp3", action: Audio.ACTION.FAILURE },
			]);
		});

	});


	describe("Debug mode", () => {

		it("displays exception stack trace for TaskErrors when --debug parameter specified", async () => {
			const { tasks, cli, stdout } = createCli({
				args: [ "my_task", "--debug" ],
			});
			tasks.defineTask("my_task", IRRELEVANT_FN);

			const buildFnAsync = () => {
				throw new TaskError("my error");
			};

			await runAsync({ cli, tasks, buildFnAsync });

			assert.includes(stdout[0], " at ");
		});

		it("displays task start, stop, and timing when --debug parameter specified", async () => {
			const { tasks, cli, clock, stdoutTracker } = createCli({
				args: [ "parent_task", "--debug" ],
			});

			tasks.defineTask("parent_task", async () => {
				await tasks.runTasksAsync([ "child_task" ], IRRELEVANT_OPTIONS);
				await clock.tickAsync(100);
			});
			tasks.defineTask("child_task", async () => {
				await tasks.runTasksAsync([ "grandchild_task1", "grandchild_task2" ], IRRELEVANT_OPTIONS);
				await clock.tickAsync(200);
			});
			tasks.defineTask("grandchild_task1", async () => {
				await clock.tickAsync(300);
			});
			tasks.defineTask("grandchild_task2", async () => {
				await clock.tickAsync(400);
			});

			const buildFnAsync = async () => {
				await tasks.runTasksAsync([ "parent_task" ], IRRELEVANT_OPTIONS);
			};

			// run CLI twice to ensure it turns off event tracker (or we'll get doubled-up data in output)
			await runAsync({ cli, tasks, buildFnAsync });
			stdoutTracker.consume();

			await runAsync({ cli, tasks, successMessage: "my success", buildFnAsync });

			assert.equal(stdoutTracker.data, [
				Colors.white.inverse("start: parent_task\n"),
				Colors.white.inverse("start: child_task\n"),
				Colors.white.inverse("start: grandchild_task1\n"),
				Colors.white.inverse("end: grandchild_task1 (0.30s)\n"),
				Colors.white.inverse("start: grandchild_task2\n"),
				Colors.white.inverse("end: grandchild_task2 (0.40s)\n"),
				Colors.white.inverse("end: child_task (0.20s)\n"),
				Colors.white.inverse("end: parent_task (0.10s)\n"),
				"\n" +
				Colors.brightGreen.inverse(`   my success   `) + " " + Colors.brightWhite.dim("(1.00s)") + "\n",
			]);
		});

	});


	describe("Command-line help", () => {

		it("displays available tasks (in the order added) and options when --help or -h provided", async () => {
			await assertTasksShown("--help");
			await assertTasksShown("-h");

			async function assertTasksShown(arg: string): Promise<void> {
				const { tasks, cli, stdout } = createCli({ args: [ arg ] });
				tasks.defineTask("task1", IRRELEVANT_FN);
				tasks.defineTask("task3", IRRELEVANT_FN);
				tasks.defineTask("task2", IRRELEVANT_FN);

				const { returnValue } = await runAsync({ cli, tasks });
				assert.equal(returnValue, "__CLI__", "should have failed CLI task");

				assert.equal(stdout, [
					"\n" +
					`${Colors.brightWhite.underline("Global options:")}\n`,
					`${Colors.white.bold("--debug    ")}  Show extra details, including error stack traces\n`,
					`${Colors.white.bold("--help (-h)")}  Show help\n`,
					"\n" +
					Colors.brightWhite.underline("Tasks:") + "\n",
					`${Colors.white.bold("task1")}  \n`,
					`${Colors.white.bold("task3")}  \n`,
					`${Colors.white.bold("task2")}  \n`,
					"\n",
				]);
			}
		});

		it("adds --mute global option when sounds have been defined", async () => {
			const { tasks, cli, stdout } = createCli({ args: [ "--help" ] });
			tasks.setSounds({
				success: IRRELEVANT_FILENAME,
				failure: IRRELEVANT_FILENAME,
			});

			const { returnValue } = await runAsync({ cli, tasks });

			assert.equal(returnValue, TaskCli.CLI_FAILURE);
			assert.equal(stdout.slice(0, 4), [
				`\n${Colors.brightWhite.underline("Global options:")}\n`,
				`${Colors.white.bold("--debug    ")}  Show extra details, including error stack traces\n`,
				`${Colors.white.bold("--help (-h)")}  Show help\n`,
				`${Colors.white.bold("--mute     ")}  Don't play sounds\n`,
			]);
		});

		it("displays global options in alphabetical order", async () => {
			const globalOptions = {
				myOption: { type: "boolean", description: "my option" },
				withShortName: { type: "boolean", short: "w", description: "with short name" },
				noDescription: { type: "boolean" },
				stringOption: { type: "string" },
				stringWithShort: { type: "string", short: "s" },
			} as const;
			const { cli, tasks, stdout } = createCli({ args: [ "--help" ], options: globalOptions });

			const { returnValue } = await runAsync({ cli, tasks });

			assert.equal(returnValue, TaskCli.CLI_FAILURE);
			assert.equal(stdout.slice(0, 8), [
				`\n${Colors.brightWhite.underline("Global options:")}\n`,
				`${Colors.white.bold("--debug                 ")}  Show extra details, including error stack traces\n`,
				`${Colors.white.bold("--help (-h)             ")}  Show help\n`,
				`${Colors.white.bold("--myOption              ")}  my option\n`,
				`${Colors.white.bold("--noDescription         ")}  \n`,
				`${Colors.white.bold("--stringOption=…        ")}  \n`,
				`${Colors.white.bold("--stringWithShort=… (-s)")}  \n`,
				`${Colors.white.bold("--withShortName (-w)    ")}  with short name\n`,
			]);
		});

		it("displays task descriptions where available", async () => {
			const { tasks, cli, stdout } = createCli({ args: [ "--help" ] });
			tasks.defineTask("task1", () => {});
			tasks.defineTask("task2Longer", () => {});
			tasks.defineTask("task3", () => {});

			tasks.setDescriptions({
				task3: "Task 3 description",
				task2Longer: "Task 2 description",
			});

			await runAsync({ cli, tasks });
			assert.equal(stdout.slice(3), [
				`\n${Colors.brightWhite.underline("Tasks:")}\n`,
				`${Colors.white.bold("task1      ")}  \n`,
				`${Colors.white.bold("task2Longer")}  Task 2 description\n`,
				`${Colors.white.bold("task3      ")}  Task 3 description\n`,
				"\n",
			]);
		});

		it("displays task-specific options in alphabetical order", async () => {
			const { tasks, cli, stdout } = createCli({ args: [ "--help" ] });
			tasks.defineTask("task1", () => {});
			tasks.defineTask("task2", () => {});
			tasks.setDescriptions({ task1: "first task", task2: "second task" });

			tasks.setCommandLineOptions({
				zzz: { type: "boolean", tasks: [ "task2" ]},
				option1: { type: "boolean", short: "a", description: "option 1", tasks: [ "task1", "task2" ] },
				option2: { type: "string", description: "option 2", tasks: [ "task2" ] },
			});

			await runAsync({ cli, tasks });

			assert.equal(stdout.slice(3), [
				`\n${Colors.brightWhite.underline("Tasks:")}\n`,
				`${Colors.white.bold("task1           ")}  first task\n`,
				`${Colors.white.bold("  --option1 (-a)")}    option 1\n`,
				`${Colors.white.bold("task2           ")}  second task\n`,
				`${Colors.white.bold("  --option1 (-a)")}    option 1\n`,
				`${Colors.white.bold("  --option2=…   ")}    option 2\n`,
				`${Colors.white.bold("  --zzz         ")}    \n`,
				"\n",
			]);
		});

		it("displays available tasks when no arguments provided and 'default' task doesn't exist", async () => {
			const { tasks, cli, stdout } = createCli({ args: [] });
			tasks.defineTask("my_task", () => {});

			await runAsync({ cli, tasks });
			assert.includes(stdout, `\n${Colors.brightWhite.underline("Tasks:")}\n`);
		});

		it("displays error when requested task doesn't exist", async () => {
			const { tasks, cli, stdout } = createCli({
				args: [ "my_task", "no_task1", "no_task2" ],
			});
			tasks.defineTask("my_task", IRRELEVANT_FN);

			const { taskNames, returnValue } = await runAsync({ cli, tasks, failureMessage: "my failure message" });

			assert.equal(stdout, [
				"\n" +
				Colors.brightRed.inverse("   my failure message   ") + " " + Colors.brightWhite.dim("(0.00s)") + "\n" +
				Colors.brightRed.bold("Unknown task(s): no_task1, no_task2") + "\n",
			]);
			assert.isUndefined(taskNames, "should not have run any tasks");
			assert.equal(returnValue, "__CLI__", "should have failed CLI task");
		});

	});

});


function createCli({
	args = [],
	options = {},
	audio = Audio.createNull(),
}: { args?: string[]; options?: CommandLineOptionsSpec; audio?: Audio } = {}) {
	const commandLine = CommandLine.createNull({ args });
	const stdout = ConsoleOutput.createNull();
	const stdoutTracker = stdout.track();
	const clock = Clock.createNull();
	const audioTracker = audio.track();
	const cli = new TaskCli(commandLine, stdout, clock, audio);
	const tasks = Tasks.createNull({ clock });
	tasks.setCommandLineOptions(options);

	return {
		tasks,
		cli,
		stdoutTracker,
		stdout: stdoutTracker.data,
		clock,
		audio: audioTracker.data,
	};
}

async function runAsync({
	cli,
	tasks,
	successMessage = "irrelevant_success_message",
	failureMessage = "irrelevant_failure_message",
	buildFnAsync = IRRELEVANT_FN,
}: {
	cli: TaskCli;
	tasks: Tasks<unknown>;
	successMessage?: string;
	failureMessage?: string;
	buildFnAsync?: () => void | Promise<void>;
}) {
	ensure.signature(arguments, [{
		cli: TaskCli,
		tasks: Tasks,
		successMessage: [ undefined, String ],
		failureMessage: [ undefined, String ],
		buildFnAsync: [ undefined, Function ],
	}]);

	let buildParms: {
		taskNames: string[];
		options: Record<string, unknown>;
	} | undefined;
	const returnValue = await cli.runAsync(tasks, successMessage, failureMessage, async (taskNames, options) => {
		buildParms = { taskNames, options };
		await buildFnAsync();
	});
	return { ...buildParms, returnValue };
}
