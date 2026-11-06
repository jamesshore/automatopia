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

	describe("nulled object", () => {

		it("provides defaults", () => {
			const platform = Platform.createNull();
			assert.equal(platform.os, "nulled_os");
			assert.equal(platform.architecture, "nulled_architecture");
			assert.equal(platform.nodeVersion, "nulled_version");
			assert.equal(platform.eol, "\n");
			assert.equal(platform.availableParallelism, 42);
		});

		it("can be configured", () => {
			const platform = Platform.createNull({
				os: "my_os",
				arch: "my_arch",
				nodeVersion: "my_version",
				eol: "my_eol",
				availableParallelism: 999
			});

			assert.equal(platform.os, "my_os");
			assert.equal(platform.architecture, "my_arch");
			assert.equal(platform.nodeVersion, "my_version");
			assert.equal(platform.eol, "my_eol");
			assert.equal(platform.availableParallelism, 999);
		});

	});

});
