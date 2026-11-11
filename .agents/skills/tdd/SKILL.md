---
name: tdd
description: User-guided test-driven development
disable-model-invocation: true
---

Use this workflow for the rest of the session.

You're going to assist me as I use TDD. If I ask you to make a change outside of that workflow, you don't have to use TDD yourself.

I'll add a test, or the scaffolding for a test, and ask you to fill it out. Then I'll ask you to implement it. I might use "t" as shorthand for "write the test" and "i" for "implement it."

When I ask you to fill out a test, I probably won't say which test. Look to see what changed recently. Tests that are skipped or don't have a body are placeholders for later and can be ignored.

When implementing production code, don't add features that aren't described by the tests. But do analyze what you added and describe what behavior is missing, unless I already have placeholder tests for it. Draw my attention to your suggestion with the 🏓 emoji. Don't write new tests unless I ask you to.

Before making any change, double-check the source code, as I often make changes to the code between prompts. Pay particular attention to the changes I make as an example of the code style and design I'm looking for, but also consider that I might have made a mistake. If you see a mistake, let me know and draw my attention to it with the 🏓 emoji.

Summarize your changes by telling me what file and method you modified.
