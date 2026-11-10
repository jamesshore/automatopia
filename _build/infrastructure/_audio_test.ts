// Copyright Titanium I.T. LLC. License granted under terms of "The MIT License."

import { assert, describe, it } from "../util/tests.ts";
import * as ensure from "../util/ensure.ts";
import path from "node:path";
import diagnosticsChannel from "node:diagnostics_channel";
import Audio from "./audio.ts";
import Platform from "./platform.ts";
import Shell, { type ShellOutput } from "./shell.ts";

export default describe(() => {

	describe("happy path", () => {

		it("uses 'afplay' on macOS", async () => {
			const { audio, commands } = create({ os: "darwin" });

			await audio.playSoundAsync("my_audio_file.mp3");
			assertCommand(commands, "afplay", "my_audio_file.mp3");
		});

		it("uses PowerShell on Windows", async () => {
			const { audio, commands } = create({ os: "win32" });
			const file = path.resolve("/test.wav");

			await audio.playSoundAsync(file);
			assertCommand(commands, "powershell", "-c", `(New-Object Media.SoundPlayer "${file}").PlaySync();`);
		});

		it("falls back to 'aplay' on other platforms", async () => {
			const { audio, commands } = create({ os: "linux" });
			const file = path.resolve("/test.wav");

			await audio.playSoundAsync(file);
			assertCommand(commands, "aplay", file);
		});
	});


	describe("errors", () => {

		it("fails fast if player cannot run", async () => {
			const error = new Error("spawn failed");
			const shell = Shell.createNull([ { error } ]);
			const { audio } = create({ os: "linux", shell });

			try {
				await audio.playSoundAsync("test.wav");
			}
			catch (err) {
				ensure.error(err);
				assert.equal(err.message, "Audio player failed to run: aplay");
				assert.identity(err.cause, error);
				return;
			}
			assert.fail("expected player error");
		});

		it("fails fast if player returns error code", async () => {
			const shell = Shell.createNull([ { code: 1 } ]);
			const { audio } = create({ os: "linux", shell });

			await assert.errorAsync(
				() => audio.playSoundAsync("test.wav"),
				'Audio player failed with exit code 1: aplay "test.wav"',
			);
		});

		it("can ignore player failing to run", async () => {
			const shell = Shell.createNull([ { error: new Error() } ]);
			const { audio } = create({ os: "linux", shell });

			await assert.notErrorAsync(() => audio.playSoundIgnoringErrorsAsync("test.wav"));
		});

		it("can ignore player returning error code", async () => {
			const shell = Shell.createNull([ { code: 1 } ]);
			const { audio } = create({ os: "linux", shell });

			await assert.notErrorAsync(() => audio.playSoundIgnoringErrorsAsync("test.wav"));
		});

	});



	describe("tracking", () => {

		it("tracks which files are played", async () => {
			const { audio } = create();
			const tracker = audio.track();

			await audio.playSoundAsync("first.mp3");
			await audio.playSoundIgnoringErrorsAsync("second.wav");

			assert.equal(tracker.data, [
				{ filename: "first.mp3", action: Audio.ACTION.START },
				{ filename: "first.mp3", action: Audio.ACTION.END },
				{ filename: "second.wav", action: Audio.ACTION.START },
				{ filename: "second.wav", action: Audio.ACTION.END },
			]);
		});

		it("tracks failures", async () => {
			const shell = Shell.createNull([
				{ error: new Error() },
				{ code: 999 }
			]);
			const { audio } = create({ os: "linux", shell });
			const tracker = audio.track();

			await assert.errorAsync(() => audio.playSoundAsync("first.mp3"));
			await assert.errorAsync(() => audio.playSoundAsync("second.wav"));

			assert.equal(tracker.data, [
				{ filename: "first.mp3", action: Audio.ACTION.START },
				{ filename: "first.mp3", action: Audio.ACTION.FAILURE },
				{ filename: "second.wav", action: Audio.ACTION.START },
				{ filename: "second.wav", action: Audio.ACTION.FAILURE },
			]);
		});

		it("tracks failures even when they're ignored", async () => {
			const shell = Shell.createNull([
				{ error: new Error("spawn failed") },
				{ code: 999 }
			]);
			const { audio } = create({ os: "linux", shell });
			const tracker = audio.track();

			await audio.playSoundIgnoringErrorsAsync("first.mp3");
			await audio.playSoundIgnoringErrorsAsync("second.wav");

			assert.equal(tracker.data, [
				{ filename: "first.mp3", action: Audio.ACTION.START },
				{ filename: "first.mp3", action: Audio.ACTION.FAILURE_IGNORED },
				{ filename: "second.wav", action: Audio.ACTION.START },
				{ filename: "second.wav", action: Audio.ACTION.FAILURE_IGNORED },
			]);
		});

	});


	describe("nulled instance", () => {

		it("simulates playing files without actually spawning the process that plays them", async () => {
			const audio = Audio.createNull();

			const spawns = await trackProcessSpawnsAsync(async () => {
				await audio.playSoundAsync("irrelevant_file");
				await audio.playSoundIgnoringErrorsAsync("irrelevant_file");
			});

			assert.equal(spawns, []);
		});

		it("can be configured to fail", async () => {
			const audio = Audio.createNull([ { fail: true }, { fail: false }, { fail: true } ]);

			await assert.errorAsync(() => audio.playSoundAsync("irrelevant.mp3"));
			await assert.notErrorAsync(() => audio.playSoundAsync("irrelevant.mp3"));
			await assert.errorAsync(() => audio.playSoundAsync("irrelevant.mp3"));
		});

		it("simulated failures can be ignored, same as for real instances", async () => {
			const audio = Audio.createNull([ { fail: true } ]);
			await assert.notErrorAsync(() => audio.playSoundIgnoringErrorsAsync("irrelevant.mp3"));
		});

	});

});


function create({
	os = "irrelevant OS",
	shell = Shell.createNull(),
}: {
	os?: string,
	shell?: Shell
} = {}): {
	audio: Audio,
	commands: ShellOutput[]
} {
	return {
		audio: new Audio(Platform.createNull({ os }), shell),
		commands: shell.track().data,
	};
}

function assertCommand(commands: ShellOutput[], command: string, ...args: string[]): void {
	assert.equal(commands, [{ command, args }]);
}

async function trackProcessSpawnsAsync(fnAsync: () => Promise<void>): Promise<unknown[]> {
	const channel = diagnosticsChannel.channel("tracing:child_process.spawn:start");
	const spawns: unknown[] = [];
	const onSpawn = (event: unknown) => { spawns.push(event); };

	channel.subscribe(onSpawn);
	try {
		await fnAsync();
		return spawns;
	}
	finally {
		channel.unsubscribe(onSpawn);
	}
}
