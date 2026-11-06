// Copyright Titanium I.T. LLC. License granted under terms of "The MIT License."

import { assert, describe, it } from "../util/tests.ts";
import Platform from "./platform.ts";

export default describe(() => {

	it("provides the operating system platform", () => {
		const platform = Platform.create();
		assert.equal(platform.os, process.platform);
	});

	describe("nulled object", () => {

		it("defaults to MacOS", () => {
			const platform = Platform.createNull();
			assert.equal(platform.os, "darwin");
		});

		it("can be configured", () => {
			const platform = Platform.createNull({ os: "my_os" });
			assert.equal(platform.os, "my_os");
		});

	});

});
