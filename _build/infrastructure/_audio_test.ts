// Copyright Titanium I.T. LLC. License granted under terms of "The MIT License."

import { assert, describe, it } from "../util/tests.ts";
import * as ensure from "../util/ensure.ts";
import path from "node:path";
import diagnosticsChannel from "node:diagnostics_channel";
import Audio from "./audio.ts";
import Platform from "./platform.ts";
import Shell, { type NulledShellOptions, type ShellOutput } from "./shell.ts";

export default describe(() => {

	describe("happy path", () => {

		it("uses 'afplay' on macOS", async () => {
			const { audio, commands } = create("darwin");

			await audio.playSoundAsync("my_audio_file.mp3");
			assertCommand(commands, "afplay", "my_audio_file.mp3");
		});

		it("uses PowerShell on Windows", async () => {
			const { audio, commands } = create("win32");
			const file = path.resolve("/test.wav");

			await audio.playSoundAsync(file);
			assertCommand(commands, "powershell", "-c", `(New-Object Media.SoundPlayer "${file}").PlaySync();`);
		});

		it("falls back to 'aplay' on other platforms", async () => {
			const { audio, commands } = create("linux");
			const file = path.resolve("/test.wav");

			await audio.playSoundAsync(file);
			assertCommand(commands, "aplay", file);
		});

		it("tracks which files are played", async () => {
			const { audio } = create();
			const tracker = audio.track();

			await audio.playSoundAsync("first.mp3");
			await audio.playSoundAsyncIgnoringErrors("second.wav");

			assert.equal(tracker.data, [
				{ filename: "first.mp3" },
				{ filename: "second.wav" }
			]);
		});

		it("tracks failures", async () => {
			const { audio } = create("linux", [
				{ error: Object.assign(new Error("not found"), { code: "ENOENT" }) },
				{ code: 999 }
			]);
			const tracker = audio.track();

			await assert.errorAsync(() => audio.playSoundAsync("first.mp3"));
			await assert.errorAsync(() => audio.playSoundAsync("second.wav"));

			assert.equal(tracker.data, [
				{ filename: "first.mp3", failed: true },
				{ filename: "second.wav", failed: true }
			]);
		});

		it("tracks failures even when they're ignored", async () => {
			const { audio } = create("linux", [
				{ error: Object.assign(new Error("not found"), { code: "ENOENT" }) },
				{ code: 999 }
			]);
			const tracker = audio.track();

			await audio.playSoundAsyncIgnoringErrors("first.mp3");
			await audio.playSoundAsyncIgnoringErrors("second.wav");

			assert.equal(tracker.data, [
				{ filename: "first.mp3", failedButIgnored: true },
				{ filename: "second.wav", failedButIgnored: true }
			]);
		});

	});

	describe("errors", () => {

		it("fails fast if player isn't found", async () => {
			const { audio } = create("linux", [ { error: Object.assign(new Error("not found"), { code: "ENOENT" }) } ]);

			await assertPlayerErrorAsync(
				() => audio.playSoundAsync("test.wav"),
				"Audio player not found: aplay",
				"ENOENT",
			);
		});

		it("fails fast if player returns error code", async () => {
			const { audio } = create("linux", [ { code: 1 } ]);

			await assert.errorAsync(
				() => audio.playSoundAsync("test.wav"),
				'Audio player failed with exit code 1: aplay "test.wav"',
			);
		});

		it("can ignore player not being found", async () => {
			const { audio } = create("linux", [ { error: Object.assign(new Error("not found"), { code: "ENOENT" }) } ]);

			await assert.notErrorAsync(() => audio.playSoundAsyncIgnoringErrors("test.wav"));
		});

		it("can ignore player returning error code", async () => {
			const { audio } = create("linux", [ { code: 1 } ]);

			await assert.notErrorAsync(() => audio.playSoundAsyncIgnoringErrors("test.wav"));
		});

	});

	describe("nulled instance", () => {

		it("simulates playing files without actually spawning the process that plays them", async () => {
			const audio = Audio.createNull();

			const spawns = await trackProcessSpawnsAsync(async () => {
				await audio.playSoundAsync("irrelevant_file");
				await audio.playSoundAsyncIgnoringErrors("irrelevant_file");
			});

			assert.equal(spawns, []);
		});

	});

});

function create(os = "irrelevant OS", shellOptions?: NulledShellOptions): { audio: Audio, commands: ShellOutput[] } {
	const shell = Shell.createNull(shellOptions);
	return {
		audio: new Audio(Platform.createNull({ os }), shell),
		commands: shell.track().data,
	};
}

function assertCommand(commands: ShellOutput[], command: string, ...args: string[]): void {
	assert.equal(commands, [{ command, args }]);
}

async function assertPlayerErrorAsync(fnAsync: () => Promise<void>, message: string, code: string): Promise<void> {
	try {
		await fnAsync();
	}
	catch (err) {
		ensure.nodeError(err);
		assert.equal(err.message, message, "message");
		assert.equal(err.code, code, "code");
		return;
	}
	assert.fail("expected player error");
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
