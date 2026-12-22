# Publishing the standalone game

Normal pushes and pull requests test and calculate a candidate digest. They do not publish. Preserve the last public build until Jason has reviewed the intended game and associated material. A public PR still exposes source.

1. Review the exact main commit, public UI, assets and release approvals. Check that the game works without AI and excludes private records, creation controls and unapproved exhibits. File checks complement this review.
2. Record the full main commit ID and the SHA-256 printed by the successful Iron Foundry build. The digest covers the complete public file tree, including paths. Current packaging permits the game HTML, compiled JS, CSS and WebAssembly only.
3. Jason (`jws208`) starts a **new** Iron Foundry dispatch on main with the reviewed revision and digest. The workflow verifies main ancestry, tests and rebuilds the revision, checks the bytes, and uploads only the staged site. A mismatch requires inspection. Never approve a different digest just to make a deploy pass.
4. Verify the public game at `/co-op-mode/games/iron-foundry/`. Record the successful revision and digest. Roll back with another owner dispatch for a prior approved main revision and its saved digest. Reruns are ineligible.

This gate applies to the existing single-game Pages site. Replace the site assembly step before hosting multiple episode snapshots. Keep historical workflow runs with older deploy logic out of release operations. Configure GitHub environment restrictions independently if required.
