// Copyright Titanium I.T. LLC. License granted under terms of "The MIT License."
import { assert, describe, it } from "../util/tests.ts";
import * as ensure from "../util/ensure.ts";
import Shell, { type ShellResult } from "./shell.ts";

export default describe(() => {

	describe("basics", () => {

		it("runs a program and outputs stdout and stderr", async () => {
			const { stdout, stderr } = await runNestedShellAsync(() => {
				const shell = Shell.create();
				shell.execAsync("node", "-e",
					"process.stdout.write('my stdout'); process.stderr.write('my stderr');"
				);
			});

			assert.equal(stderr, "my stderr");
			assert.equal(stdout, "my stdout");
		});

		it("can be constructed with silent option that doesn't output stdout and stderr", async () => {
			const { stdout, stderr } = await runNestedShellAsync(() => {
				const shell = Shell.createSilent();
				shell.execAsync("node", "-e",
					"process.stdout.write('my stdout'); process.stderr.write('my stderr');"
				);
			});

			assert.equal(stderr, "", "stderr");
			assert.equal(stdout, "", "stdout");
		});

		it("returns stdout and stderr", async () => {
			const shell = Shell.createSilent();
			const { stdout, stderr } = await shell.execAsync("node", "-e",
				"process.stdout.write('my stdout'); process.stderr.write('my stderr')"
			);

			assert.equal(stdout, "my stdout");
			assert.equal(stderr, "my stderr");
		});

		it("returns error code", async () => {
			const shell = Shell.createSilent();
			const { code } = await shell.execAsync("node", "-e",
				"process.exit(77);",
			);

			assert.equal(code, 77);
		});

		it("can be cancelled", async () => {
			const shell = Shell.createSilent();
			const { execPromise, cancelFnAsync } = shell.exec("node", "-e", "while (true);");

			await cancelFnAsync();
			const { code } = await execPromise;    // if cancelFn doesn't work, this never exits
			assert.equal(code, null);

			// execPromise also resolves with stdout and stderr, but that's too much work to test. We'd have to
			// somehow delay cancelFnAsync() until after stdout had been written, and there's no easy way to determine
			// that. (It can be done by piping the output, but it's probably not worth it.)
    });

		it("does nothing when cancelling a function that's already exited", async () => {
			const shell = Shell.createSilent();
			const { execPromise, cancelFnAsync } = shell.exec("node", "-e", "");

			await execPromise;
			await assert.notErrorAsync(
				() => cancelFnAsync(),
			);
		});

		it("throws an exception when the file doesn't exist", async () => {
			const shell = Shell.createSilent();

			try {
				await shell.execAsync("no_such_program");
			}
			catch (err) {
				ensure.nodeError(err);

				assert.match(err.message, /no_such_program/);
				assert.equal(err.code, "ENOENT");
				return;
			}
			assert.fail("expected exception");
		});

		it("does nothing when cancelling after a missing command error", async () => {
			const shell = Shell.createSilent();
			const { execPromise, cancelFnAsync } = shell.exec("my_program");

			await assert.errorAsync(() => execPromise, /ENOENT/, "should have error");
			await assert.notErrorAsync(() => cancelFnAsync());
		});

	});


	describe("preambles", () => {

		it("can be executed with a preamble that's displayed before any output", async () => {
			const { stdout, stderr } = await runNestedShellAsync(() => {
				const shell = Shell.create();
				shell.execWithPreambleAsync("my preamble|", "node", "-e",
					"process.stdout.write('my stdout');"
				);
			});

			assert.equal(stdout, "my preamble|my stdout");
			assert.equal(stderr, "");
		});

		it("displays preamble before stderr too", async () => {
			const { stdout, stderr } = await runNestedShellAsync(() => {
				const shell = Shell.create();
				shell.execWithPreambleAsync("my preamble|", "node", "-e",
					"process.stderr.write('my stderr');"
				);
			});

			assert.equal(stdout, "my preamble|");
			assert.equal(stderr, "my stderr");
		});

		it("only displays preamble once", async () => {
			const { stdout, stderr } = await runNestedShellAsync(() => {
				const shell = Shell.create();
				shell.execWithPreambleAsync("my preamble|", "node", "-e",
					"process.stdout.write('my stdout 1');" +
					"process.stderr.write('my stderr 1');" +
					"process.stdout.write('my stdout 2');" +
					"process.stderr.write('my stderr 2');"
				);
			});

			assert.equal(stdout, "my preamble|my stdout 1my stdout 2");
			assert.equal(stderr, "my stderr 1my stderr 2");
		});

		it("doesn't display preamble if command doesn't have any output", async () => {
			const { stdout, stderr } = await runNestedShellAsync(() => {
				const shell = Shell.create();
				shell.execWithPreambleAsync("my preamble|", "node", "-e", "");
			});

			assert.equal(stdout, "");
			assert.equal(stderr, "");
		});

	});


	describe("tracking", () => {

		it("tracks command and arguments", async () => {
			const shell = Shell.createNull();
			const tracker = shell.track();

			await shell.execAsync("my command", "arg 1", "arg 2", "arg 3");
			await shell.execAsync("2nd command");

			assert.equal(tracker.data, [{
				command: "my command",
				args: [ "arg 1", "arg 2", "arg 3" ],
			}, {
				command: "2nd command",
				args: [],
			}]);
		});

		it("tracks preambles regardless (even if no output was written)", async () => {
			const shell = Shell.createNull();
			const tracker = shell.track();

			await shell.execWithPreambleAsync("my preamble", "my command");

			assert.equal(tracker.data, [{
				command: "my command",
				preamble: "my preamble",
				args: [],
			}]);

		});

		it("tracks cancellations", async () => {
			const shell = Shell.create();
			const tracker = shell.track();

			const { cancelFnAsync } = await shell.exec("node", "-e", "while(true);");
			await cancelFnAsync();

			assert.equal(tracker.data, [{
				command: "node",
				args: [ "-e", "while(true);" ],
			}, {
				command: "node",
				args: [ "-e", "while(true);" ],
				cancelled: true,
			}]);
		});

		it("doesn't track cancellations that occur after the process has exited", async () => {
			const shell = Shell.createNull();
			const tracker = shell.track();

			const { execPromise, cancelFnAsync } = await shell.exec("node", "-e", "while(true);");
			await execPromise;
			await cancelFnAsync();

			assert.equal(tracker.data, [{
				command: "node",
				args: [ "-e", "while(true);" ],
			}]);
		});

	});


	describe("nulled object", () => {

		const IRRELEVANT_PROGRAM = "irrelevant program";

		it("doesn't run anything", async () => {
			const { code } = await runNestedShellAsync(() => {
				const shell = Shell.createNull();
				shell.execAsync("no_such_program!");
			});
			assert.equal(code, 0, "code");
		});

		it("can be cancelled", async () => {
			const shell = Shell.createNull();
			const { execPromise, cancelFnAsync } = await shell.exec(IRRELEVANT_PROGRAM);

			await cancelFnAsync();
			await execPromise;
		});

		it("provides default output and code", async () => {
			const shell = Shell.createNull();
			const { stdout, stderr, code } = await shell.execAsync(IRRELEVANT_PROGRAM);

			assert.equal(stderr, "", "stderr");
			assert.equal(stdout, "", "stdout");
			assert.equal(code, 0, "code");
		});

		it("allows output and code to be configured", async () => {
			const shell = Shell.createNull([{
				stdout: "stdout 1",
				stderr: "stderr 1",
				code: 1,
			}, {
				stdout: "stdout 2",
				stderr: "stderr 2",
				code: 2,
			}]);

			let { stdout, stderr, code } = await shell.execAsync(IRRELEVANT_PROGRAM);
			assert.equal(stdout, "stdout 1", "stdout");
			assert.equal(stderr, "stderr 1", "stderr");
			assert.equal(code, 1, "code");

			({ stdout, stderr, code } = await shell.execAsync(IRRELEVANT_PROGRAM));
			assert.equal(stdout, "stdout 2", "stdout");
			assert.equal(stderr, "stderr 2", "stderr");
			assert.equal(code, 2, "code");
		});

		it("can be configured to say the file wasn't found (which throws an exception)", async () => {
			const shell = Shell.createNull([{ notFound: true }]);

			try {
				await shell.execAsync("my_program");
			}
			catch (err) {
				ensure.nodeError(err);

				assert.equal(err.message, "Nulled Shell was configured to throw ENOENT: my_program");
				assert.equal(err.code, "ENOENT");
				return;
			}
			assert.fail("expected exception");
		});

	});

});

async function runNestedShellAsync(fn: () => void): Promise<ShellResult> {
	// Okay, this is weird stuff. But it's necessary to test the create() and createSilent() methods.
	//
	// What I'm doing here is shelling out to Node to run the provided function. The reason I do this is so that
	// I can evaluate the results of the function. But it means I'm using the system under test (Shell) to test the
	// system under test (Shell again). That's a bit weird.
	//
	// In addition, I'm taking the function that's been passed in and converting it to a string argument that I
	// can pass to Node. I do that by calling .toString() on the function, which returns the original text of the
	// function. (JavaScript--either crazy or amazing, depending on your point of view.) Then I wrap the text of
	// that function in just enough code to allow it to run.
	//
	// To make matters worse, the code that imports Shell has some seemingly-unnecessary
	// concatenation. That's because our build searches for import statements for its dependency analysis,
	// and we have to make sure it doesn't find this one, because it's not a real import, and if it thought
	// it was, the dependency analysis would fail.
	const program =
		"import Shell fr" + `om "${import.meta.dirname}/shell.ts";\n` +
		`(${fn})();\n`;

	const testbedShell = Shell.createSilent();
	return await testbedShell.execAsync("node", "--input-type=module", "--eval", program);
}
