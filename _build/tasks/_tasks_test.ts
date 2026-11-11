// Copyright Titanium I.T. LLC. License granted under terms of "The MIT License."
import { assert, describe, it } from "../util/tests.ts";
import Tasks, { type ErrorWithFailedTask, type NulledTasksOptions, type TaskOutput } from "./tasks.ts";
import * as ensure from "../util/ensure.ts";
import Clock from "../infrastructure/clock.ts";
import FileSystem from "../infrastructure/file_system.ts";

const IRRELEVANT_OPTIONS = { irrelevantOptions: true };
const IRRELEVANT_FILENAME = "irrelevant";
const IRRELEVANT_FN = () => {};

export default describe(() => {

	describe("defining and running tasks", () => {

		it("runs tasks", async () => {
			const { tasks } = createTasks();

			let task1Ran = false;
			tasks.defineTask("task1", () => {
				task1Ran = true;
			});

			let task2Ran = false;
			tasks.defineTask("task2", () => {
				task2Ran = true;
			});

			let task3Ran = false;
			tasks.defineTask("task3", () => {
				task3Ran = true;
			});

			await tasks.runTasksAsync([ "task1", "task3" ], IRRELEVANT_OPTIONS);
			assert.equal(task1Ran, true, "task 1 ran");
			assert.equal(task2Ran, false, "task 2 did not run");
			assert.equal(task3Ran, true, "task 3 ran");
		});

		it("runs async tasks", async () => {
			const { tasks } = createTasks();

			let taskRan = false;
			tasks.defineTask("my_task", async () => {
				await new Promise<void>((resolve) => {
					setImmediate(() => {
						taskRan = true;
						resolve();
					});
				});
			});

			await tasks.runTasksAsync([ "my_task" ], IRRELEVANT_OPTIONS);
			assert.equal(taskRan, true, "task ran");
		});

		it("passes arbitrary options through to tasks", async () => {
			const { tasks } = createTasks();

			let actualOptions;
			tasks.defineTask("my_task", (optionsParm) => {
				actualOptions = optionsParm;
			});

			const expectedOptions = { myOptions: true };
			await tasks.runTasksAsync([ "my_task" ], expectedOptions);

			assert.equal(actualOptions, expectedOptions);
		});

	});


	describe("events and tracking", () => {

		it("tracks task events", async () => {
			const { tasks, clock } = createTasks();

			tasks.defineTask("parent_task", async () => {
				await tasks.runTasksAsync([ "child_task" ], IRRELEVANT_OPTIONS);
				await clock.tickAsync(100);
			});
			tasks.defineTask("child_task", async () => {
				await clock.tickAsync(200);
			});

			const tracker = tasks.track();
			await tasks.runTasksAsync([ "parent_task" ], IRRELEVANT_OPTIONS);

			assert.equal(tracker.data, [
				{ task: "parent_task", action: "start", timestamp: 0 },
				{ task: "child_task", action: "start", timestamp: 0 },
				{ task: "child_task", action: "end", timestamp: 200 },
				{ task: "parent_task", action: "end", timestamp: 300 },
			]);
		});

		it("emits task events", async () => {
			const { tasks, clock } = createTasks();

			tasks.defineTask("parent_task", async () => {
				await tasks.runTasksAsync([ "child_task" ], IRRELEVANT_OPTIONS);
				await clock.tickAsync(100);
			});
			tasks.defineTask("child_task", async () => {
				await clock.tickAsync(200);
			});

			const eventData: TaskOutput[] = [];
			tasks.on(Tasks.TASK_EVENT, event => eventData.push(event));
			await tasks.runTasksAsync([ "parent_task" ], IRRELEVANT_OPTIONS);

			assert.equal(eventData, [
				{ task: "parent_task", action: "start", timestamp: 0 },
				{ task: "child_task", action: "start", timestamp: 0 },
				{ task: "child_task", action: "end", timestamp: 200 },
				{ task: "parent_task", action: "end", timestamp: 300 },
			]);
		});

	});


	describe("incremental tasks", () => {

		it("runs if it's never been run before, and writes a task file", async () => {
			const { tasks, fileWrites } = createTasks({ incrementalDir: "/incremental_dir" });

			let taskRan = false;
			tasks.defineIncrementalTask("my_task", [ "/source_file" ], () => {
				taskRan = true;
			});

			await tasks.runTasksAsync([ "my_task" ], IRRELEVANT_OPTIONS);

			assert.equal(taskRan, true, "should have ran task");
			assert.equal(fileWrites, [
				{ action: FileSystem.TRACK_ACTION.WRITE, filename: "/incremental_dir/my_task.task", content: "ok" },
			], "should have written task file");
		});

		it("passes arbitrary options through to tasks", async () => {
			const { tasks } = createTasks();

			let actualOptions;
			tasks.defineIncrementalTask("my_task", [ "/source_file" ], (optionsParm) => {
				actualOptions = optionsParm;
			});

			const expectedOptions = { myOptions: true };
			await tasks.runTasksAsync([ "my_task" ], expectedOptions);

			assert.equal(actualOptions, expectedOptions);
		});

		it("doesn't run or write file if the file exists and is newer than the source files", async () => {
			const fileSystem = FileSystem.createNull({
				"/incremental_dir/my_task.task": { modified: 100 },
				"/source_file1": { modified: 50 },
				"/source_file2": { modified: 50 },
			});
			const { tasks, fileWrites } = createTasks({ fileSystem, incrementalDir: "/incremental_dir" });

			let taskRan = false;
			tasks.defineIncrementalTask("my_task", [ "/source_file1", "/source_file2" ], () => {
				taskRan = true;
			});

			await tasks.runTasksAsync([ "my_task" ], IRRELEVANT_OPTIONS);

			assert.equal(taskRan, false, "should not have ran task");
			assert.equal(fileWrites, [], "should not have written task file");
		});

		it("does run and write file if the file exists but isn't newer than the source files", async () => {
			const fileSystem = FileSystem.createNull({
				"/incremental_dir/my_task.task": { modified: 100 },
				"/source_file1": { modified: 100 },
				"/source_file2": { modified: 50 },
			});
			const { tasks, fileWrites } = createTasks({ fileSystem, incrementalDir: "/incremental_dir" });

			let taskRan = false;
			tasks.defineIncrementalTask("my_task", [ "/source_file1", "/source_file2" ], () => {
				taskRan = true;
			});

			await tasks.runTasksAsync([ "my_task" ], IRRELEVANT_OPTIONS);

			assert.equal(taskRan, true, "should have ran task");
			assert.equal(fileWrites, [
				{ action: FileSystem.TRACK_ACTION.WRITE, filename: "/incremental_dir/my_task.task", content: "ok" },
			], "should have written task file");
		});

	});


	describe("exception handling", () => {

		it("throws exception when task has already been defined", async () => {
			const { tasks } = createTasks();

			tasks.defineTask("my_task", IRRELEVANT_FN);
			await assert.errorAsync(
				() => tasks.defineTask("my_task", IRRELEVANT_FN),
				"Task already defined: my_task",
			);
		});

		it("throws exception when requested tasks don't exist", async () => {
			const { tasks } = createTasks();

			let taskRan = false;
			tasks.defineTask("my_task", () => {
				taskRan = true;
			});

			await assert.errorAsync(
				() => tasks.runTasksAsync([ "my_task", "no_such_task", "another_no_such_task" ], IRRELEVANT_OPTIONS),
				"Unrecognized task(s): no_such_task, another_no_such_task",
			);
			assert.equal(taskRan, false, "shouldn't run any tasks");
		});

		it("propagates exceptions and adds name of failed task", async () => {
			const { tasks } = createTasks();

			tasks.defineTask("my_task", () => {
				throw new Error("my task failure");
			});

			try {
				await tasks.runTasksAsync([ "my_task" ], IRRELEVANT_OPTIONS);
				assert.fail("expected exception");
			}
			catch(err) {
				ensure.error(err);

				assert.equal(err.message, "my task failure", "exception's message");
				assert.equal((err as ErrorWithFailedTask).failedTask, "my_task", "exception's failed task");
			}
		});

		it("doesn't overwrite name of failed task when tasks are nested", async () => {
			const { tasks } = createTasks();

			tasks.defineTask("parent_task", async () => {
				await tasks.runTasksAsync([ "child_task" ], IRRELEVANT_OPTIONS);
			});
			tasks.defineTask("child_task", () => {
				throw new Error("child task failure");
			});

			try {
				await tasks.runTasksAsync([ "parent_task" ], IRRELEVANT_OPTIONS);
				assert.fail("expected exception");
			}
			catch(err) {
				ensure.error(err);

				assert.equal(err.message, "child task failure", "exception's message");
				assert.equal((err as ErrorWithFailedTask).failedTask, "child_task", "exception's failed task");
			}
		});

	});


	describe("task lists and descriptions", () => {

		it("says if a task exists", () => {
			const { tasks } = createTasks();

			tasks.defineTask("my_task", IRRELEVANT_FN);

			assert.equal(tasks.hasTask("my_task"), true, "should have task");
			assert.equal(tasks.hasTask("no_such_task"), false, "should not have task");
		});

		it("provides a list of defined tasks", () => {
			const { tasks } = createTasks();

			tasks.defineTask("task1", IRRELEVANT_FN);
			tasks.defineTask("task2", IRRELEVANT_FN);
			tasks.defineTask("task3", IRRELEVANT_FN);

			assert.equal(tasks.listTasks(), [
				{ name: "task1", description: "", options: {} },
				{ name: "task2", description: "", options: {} },
				{ name: "task3", description: "", options: {} },
			]);
		});

		it("allows descriptions to be added to tasks", () => {
			const { tasks } = createTasks();

			tasks.defineTask("task1", IRRELEVANT_FN);
			tasks.defineTask("task2", IRRELEVANT_FN);
			tasks.defineTask("task3", IRRELEVANT_FN);

			tasks.setDescriptions({
				task1: "description 1",
				task3: "description 3",
			});

			assert.equal(tasks.listTasks(), [
				{ name: "task1", description: "description 1", options: {} },
				{ name: "task2", description: "", options: {} },
				{ name: "task3", description: "description 3", options: {} },
			]);
		});

		it("can add descriptions in stages", () => {
			const { tasks } = createTasks();

			tasks.defineTask("task1", IRRELEVANT_FN);
			tasks.defineTask("task2", IRRELEVANT_FN);
			tasks.defineTask("task3", IRRELEVANT_FN);

			tasks.setDescriptions({ task1: "description 1" });
			tasks.setDescriptions({ task3: "description 3" });

			assert.equal(tasks.listTasks(), [
				{ name: "task1", description: "description 1", options: {} },
				{ name: "task2", description: "", options: {} },
				{ name: "task3", description: "description 3", options: {} },
			]);

		});

		it("throws an exception when setting the description for a task that doesn't exist", () => {
			const { tasks } = createTasks();

			assert.error(
				() => tasks.setDescriptions({ noSuchTask: "irrelevant description" }),
				"Attempted to set description for 'noSuchTask', but that task hasn't been defined",
			);
		});

		it("throws an exception when setting the description for a task that already has a description", () => {
			const { tasks } = createTasks();
			tasks.defineTask("my_task", IRRELEVANT_FN);
			tasks.setDescriptions({ my_task: "my description" });

			assert.error(
				() => tasks.setDescriptions({ my_task: "another description" }),
				"Attempted to set description for 'my_task', but that task already has a description",
			);
		});

	});


	describe("command-line options", () => {

		it("defaults to having no options", () => {
			const { tasks } = createTasks();
			tasks.defineTask("task1", IRRELEVANT_FN);

			assert.equal(tasks.globalOptions, {}, "global options");
			assert.equal(tasks.listTasks(), [
				{ name: "task1", description: "", options: {} },
			], "task options");
		});

		it("has global options", () => {
			const options = {
				option1: { type: "boolean" },
				option2: { type: "string" },
			} as const;

			const { tasks } = createTasks();
			tasks.setCommandLineOptions(options);

			assert.equal(tasks.globalOptions, options);
		});

		it("has task-specific options", () => {
			const { tasks } = createTasks();
			tasks.defineTask("task1", IRRELEVANT_FN);
			tasks.defineTask("task2", IRRELEVANT_FN);

			const options = {
				option1a: { type: "boolean", short: "a", description: "description 1a", tasks: [ "task1" ] },
				option1b: { type: "string", tasks: [ "task1" ] },
				option2: { type: "boolean", tasks: [ "task2" ] },
			} as const;
			tasks.setCommandLineOptions(options);

			assert.equal(tasks.listTasks(), [
				{
					name: "task1",
					description: "",
					options: {
						option1a: { type: "boolean", short: "a", description: "description 1a" },
						option1b: { type: "string" },
					},
				},
				{
					name: "task2",
					description: "",
					options: { option2: { type: "boolean" } },
				},
			]);
		});

		it("supports multiple tasks per option", () => {
			const { tasks } = createTasks();
			tasks.defineTask("task1", IRRELEVANT_FN);
			tasks.defineTask("task2", IRRELEVANT_FN);
			tasks.defineTask("task3", IRRELEVANT_FN);

			tasks.setCommandLineOptions({
				shared: { type: "boolean", tasks: [ "task1", "task2" ] },
			});

			assert.equal(tasks.listTasks(), [
				{ name: "task1", description: "", options: { shared: { type: "boolean" } } },
				{ name: "task2", description: "", options: { shared: { type: "boolean" } } },
				{ name: "task3", description: "", options: {} },
			]);
		});

		it("provides command-line option specification", () => {
			const { tasks } = createTasks();
			tasks.defineTask("task1", IRRELEVANT_FN);
			tasks.setCommandLineOptions({
				global: { type: "boolean", short: "g", description: "global option" },
				specific: { type: "string", multiple: true, tasks: [ "task1" ], description: "task option" },
			});

			assert.equal(tasks.parserOptionsSpec, {
				global: { type: "boolean", short: "g" },
				specific: { type: "string", multiple: true },
			});
		});

		it("merges reserved command-line options to create a new Tasks object that contains both", () => {
			const { tasks } = createTasks();
			tasks.defineTask("myTask", IRRELEVANT_FN);
			tasks.defineTask("anotherTask", IRRELEVANT_FN);
			tasks.setDescriptions({ myTask: "my description" });
			tasks.setCommandLineOptions({ myOption: { type: "string" } });
			tasks.setSounds({
				success: "success.mp3",
				failure: "failure.wav",
				taskFailure: { myTask: "my_task_failure.mp3" },
			});

			const reservedOptions = {
				reserved: { type: "boolean" },
			} as const;

			const mergedTasks = tasks.withReservedOptions(reservedOptions);

			assert.equal(mergedTasks.globalOptions, {
				myOption: { type: "string" },
				reserved: { type: "boolean" },
			}, "merged options");
			assert.equal(mergedTasks.listTasks(), [
				{ name: "myTask", description: "my description", options: {} },
				{ name: "anotherTask", description: "", options: {} },
			], "new instance tasks and descriptions");
			assert.equal(tasks.globalOptions, {
				myOption: { type: "string" }
			}, "original options");

			assert.equal(mergedTasks.successSound, "success.mp3", "new instance success sound");
			assert.equal(mergedTasks.failureSound, "failure.wav", "new instance failure sound");
			assert.equal(mergedTasks.failureSoundFor("myTask"), "my_task_failure.mp3", "new instance task failure sound");
		});
		
		it("fails fast if multiple options specify the same short name", () => {
			const { tasks } = createTasks();

			assert.error(
				() => tasks.setCommandLineOptions({
					option1: { type: "boolean", short: "a" },
					option2: { type: "string", short: "a" },
				}),
				"Duplicate short option: a",
			);
		});

		it("fails fast if an option specifies a task that doesn't exist", () => {
			const { tasks } = createTasks();

			assert.error(
				() => tasks.setCommandLineOptions({
					myOption: { type: "boolean", tasks: [ "missing_task" ] },
				}),
				"Attempted to set options for 'missing_task', but that task hasn't been defined",
			);
		});

		it("fails fast if reserved options collide with global option names", () => {
			const { tasks } = createTasks();
			tasks.setCommandLineOptions({ myOption: { type: "string" } });

			assert.error(
				() => tasks.withReservedOptions({ myOption: { type: "boolean" } }),
				"The '--myOption' option is reserved",
			);
		});

		it("fails fast if reserved options collide with global option short names", () => {
			const { tasks } = createTasks();
			tasks.setCommandLineOptions({ myOption: { type: "string", short: "a" } });

			assert.error(
				() => tasks.withReservedOptions({ reserved: { type: "boolean", short: "a" } }),
				"The '-a' short option is reserved",
			);
		});

		it("fails fast if reserved options collide with task option names", () => {
			const { tasks } = createTasks();
			tasks.defineTask("myTask", IRRELEVANT_FN);
			tasks.setCommandLineOptions({ myOption: { type: "string", tasks: [ "myTask" ] } });

			assert.error(
				() => tasks.withReservedOptions({ myOption: { type: "boolean" } }),
				"The '--myOption' option is reserved",
			);
		});

		it("fails fast if reserved options collide with task option short names", () => {
			const { tasks } = createTasks();
			tasks.defineTask("myTask", IRRELEVANT_FN);
			tasks.setCommandLineOptions({ myOption: { type: "string", short: "a", tasks: [ "myTask" ] } });

			assert.error(
				() => tasks.withReservedOptions({ reserved: { type: "boolean", short: "a" } }),
				"The '-a' short option is reserved",
			);
		});

	});


	describe("sound files", () => {

		it("defaults to no sounds", () => {
			const { tasks } = createTasks();
			tasks.defineTask("my_task", IRRELEVANT_FN);

			assert.isUndefined(tasks.successSound, "success sound");
			assert.isUndefined(tasks.failureSound, "failure sound");
			assert.isUndefined(tasks.failureSoundFor("my_task"), "task failure sound");
			assert.equal(tasks.hasSounds, false, "has sounds");
		});

		it("supports global success and failure sound files", () => {
			const { tasks } = createTasks();
			tasks.defineTask("my_task", IRRELEVANT_FN);

			tasks.setSounds({
				success: "success.mp3",
				failure: "failure.wav",
			});

			assert.equal(tasks.successSound, "success.mp3");
			assert.equal(tasks.failureSound, "failure.wav");
			assert.equal(tasks.failureSoundFor("my_task"), "failure.wav");
			assert.equal(tasks.hasSounds, true);
		});

		it("can override failure sound file on a task-by-task basis", () => {
			const { tasks } = createTasks();
			tasks.defineTask("task1", IRRELEVANT_FN);
			tasks.defineTask("task2", IRRELEVANT_FN);

			tasks.setSounds({
				success: IRRELEVANT_FILENAME,
				failure: "generic_failure.wav",
				taskFailure: { task2: "task2_failure.mp3" },
			});

			assert.equal(tasks.failureSoundFor("task1"), "generic_failure.wav");
			assert.equal(tasks.failureSoundFor("task2"), "task2_failure.mp3");
		});

		it("replaces previous sounds when called again", () => {
			const { tasks } = createTasks();
			tasks.defineTask("task1", IRRELEVANT_FN);
			tasks.defineTask("task2", IRRELEVANT_FN);
			tasks.setSounds({
				success: "original_success.mp3",
				failure: "original_failure.wav",
				taskFailure: { task1: "original_task1_failure.mp3" },
			});

			tasks.setSounds({
				success: "new_success.mp3",
				failure: "new_failure.wav",
				taskFailure: { task2: "new_task2_failure.mp3" },
			});

			assert.equal(tasks.successSound, "new_success.mp3");
			assert.equal(tasks.failureSound, "new_failure.wav");
			assert.equal(tasks.failureSoundFor("task1"), "new_failure.wav", "task1 after second call");
			assert.equal(tasks.failureSoundFor("task2"), "new_task2_failure.mp3", "task2 after second call");

			tasks.setSounds({
				success: "final_success.mp3",
				failure: "final_failure.wav",
			});

			assert.equal(tasks.successSound, "final_success.mp3");
			assert.equal(tasks.failureSound, "final_failure.wav");
			assert.equal(tasks.failureSoundFor("task1"), "final_failure.wav", "task1 after third call");
			assert.equal(tasks.failureSoundFor("task2"), "final_failure.wav", "task2 after third call");
		});

		it("fails fast when setting sounds for tasks that haven't been defined", () => {
			const { tasks } = createTasks();

			assert.error(
				() => tasks.setSounds({
					success: "irrelevant.mp3",
					failure: "irrelevant.mp3",
					taskFailure: { missing_task: "my_file.mp3" },
				}),
				"Attempted to set sounds for 'missing_task', but that task hasn't been defined",
			);
		});

		it("fails fast when attempting to retrieve sound for tasks that haven't been defined", () => {
			const { tasks } = createTasks();

			assert.error(
				() => tasks.failureSoundFor("missing_task"),
				"Attempted to get failure sound for 'missing_task', but that task hasn't been defined",
			);
		});

	});

});


function createTasks({
	incrementalDir = "/irrelevant/incremental/dir",
	clock = Clock.createNull(),
	fileSystem = FileSystem.createNull(),
}: NulledTasksOptions = {}) {
	const writeTracker = fileSystem.track();
	const tasks = new Tasks(incrementalDir, clock, fileSystem);

	return {
		tasks,
		fileWrites: writeTracker.data,
		clock,
	};
}
