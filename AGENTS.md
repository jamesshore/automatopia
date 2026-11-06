# Validation

To validate code changes, run `./build.sh quick`. To also validate types, run `./build.sh quick typecheck`.

For speed, this is an incremental build. If a test or lint doesn't run, that means it passed in a previous run, which you may not have seen. You can take skipped tests as evidence that they passed.

# Design

The first time you work on a file, look at several nearby files for examples of expected design style. Summarize any new lessons about my design principles and wait for me to confirm before making any changes to that file.

Within functions, use blank lines to clarify intent. Organize functions and methods with central concepts first and special cases coming later, and related functions/methods placed next to each other.

Tests follow the same principle. Central, happy-path usage comes first, edge cases come later. We generally don't write tests for types or runtime assertions meant to catch programmer mistakes.

Don't use loops or conditionals in tests. If needed, those go in helper functions.

Functions may be nested when they're tightly coupled to the caller.

# Documentation

The top-level `readme.md` describes the overall project. Public-facing classes and methods have JSDoc comments. Do not write or update documentation unless explicitly asked to do so, except for mechanical changes such as updating parameter names, types, filenames, etc. Instead, inform me when a documentation change is needed, and draw my attention to it using the 📕emoji.