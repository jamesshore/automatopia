// Copyright Titanium I.T. LLC. License granted under terms of "The MIT License."

import { assert, describe, it } from "../util/tests.ts";
import Platform from "./platform.ts";
import os from "node:os";

export default describe(() => {

	it("provides the operating system platform", () => {
		const platform = Platform.create();
		assert.equal(platform.os, process.platform);
	});

	it("provides the CPU architecture", () => {
		const platform = Platform.create();
		assert.equal(platform.architecture, process.arch);
	});

	it("provides the Node.js version", () => {
		const platform = Platform.create();
		assert.equal(platform.nodeVersion, process.version);
	});

	it("provides the end-of-line marker", () => {
		const platform = Platform.create();
		assert.equal(platform.eol, os.EOL);
	});

	it("provides the estimated maximum number of CPU threads to run simultaneously", () => {
		const platform = Platform.create();
		assert.equal(platform.availableParallelism, os.availableParallelism());
	});

	it("provides the path to the null device", () => {
		const platform = Platform.create();
		assert.equal(platform.devNull, os.devNull);
	});

	it("provides the current user's home directory", () => {
		const platform = Platform.create();
		assert.equal(platform.homeDir, os.homedir());
	});

	it("provides the host name", () => {
		const platform = Platform.create();
		assert.equal(platform.hostname, os.hostname());
	});

	it("provides the default temporary directory", () => {
		const platform = Platform.create();
		assert.equal(platform.tempDir, os.tmpdir());
	});

	describe("nulled object", () => {

		it("provides defaults", () => {
			const platform = Platform.createNull();
			assert.equal(platform.os, "nulled_os");
			assert.equal(platform.architecture, "nulled_architecture");
			assert.equal(platform.nodeVersion, "nulled_version");
			assert.equal(platform.eol, "\n");
			assert.equal(platform.availableParallelism, 42);
			assert.equal(platform.devNull, "nulled_dev_null");
			assert.equal(platform.homeDir, "nulled_home_dir");
			assert.equal(platform.hostname, "nulled_hostname");
			assert.equal(platform.tempDir, "nulled_temp_dir");
		});

		it("can be configured", () => {
			const platform = Platform.createNull({
				os: "my_os",
				arch: "my_arch",
				nodeVersion: "my_version",
				eol: "my_eol",
				availableParallelism: 999,
				devNull: "my_dev_null",
				homeDir: "my_home_dir",
				hostname: "my_hostname",
				tempDir: "my_temp_dir"
			});

			assert.equal(platform.os, "my_os");
			assert.equal(platform.architecture, "my_arch");
			assert.equal(platform.nodeVersion, "my_version");
			assert.equal(platform.eol, "my_eol");
			assert.equal(platform.availableParallelism, 999);
			assert.equal(platform.devNull, "my_dev_null");
			assert.equal(platform.homeDir, "my_home_dir");
			assert.equal(platform.hostname, "my_hostname");
			assert.equal(platform.tempDir, "my_temp_dir");
		});

	});

});
