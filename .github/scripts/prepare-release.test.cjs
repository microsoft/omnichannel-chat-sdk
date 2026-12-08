const assert = require("node:assert/strict");
const { test } = require("node:test");
const { prepareRelease } = require("./prepare-release.cjs");
const { execFileSync } = require("node:child_process");
const { mkdtempSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");

test("main publishes a commit-specific prerelease to next", () => {
	assert.deepEqual(prepareRelease("0.6.0", "refs/heads/main", "316a2fa63c58399fc5029ba8d409afd982c719cd"),
		{ version: "0.6.0-main.g316a2fa", tag: "next" });
	assert.equal(prepareRelease("0.6.0-old.1+build", "refs/heads/main", "abcdef0123").version,
		"0.6.0-main.gabcdef0");
	const leadingZero = prepareRelease("1.2.3", "refs/heads/main", "0123456789abcdef0123456789abcdef01234567").version;
	assert.equal(leadingZero, "1.2.3-main.g0123456", "an all-digit SHA with a leading zero stays valid SemVer");
	assert.equal(prepareRelease(leadingZero, "refs/heads/hotfix/check", "").version, leadingZero);
});

test("stable tags use latest and hotfix branches keep hotfix", () => {
	assert.deepEqual(prepareRelease("1.2.3", "refs/tags/v1.2.3", ""), { version: "1.2.3", tag: "latest" });
	assert.deepEqual(prepareRelease("1.2.3-hotfix.test.1", "refs/heads/hotfix/test", ""),
		{ version: "1.2.3-hotfix.test.1", tag: "hotfix" });
});

test("unsupported refs, mismatched tags, and prerelease tags fail closed", () => {
	assert.throws(() => prepareRelease("1.2.3", "refs/heads/feature/test", ""));
	assert.throws(() => prepareRelease("1.2.3", "refs/tags/v1.2.4", ""));
	assert.throws(() => prepareRelease("1.2.3-beta.1", "refs/tags/v1.2.3-beta.1", ""));
	assert.throws(() => prepareRelease("banana", "refs/tags/vbanana", ""));
	assert.throws(() => prepareRelease("1.2.3+build.1", "refs/tags/v1.2.3+build.1", ""), "build metadata breaks the notes heading match");
	assert.throws(() => prepareRelease("1.2.3", "refs/heads/main", "not-a-commit"));
	assert.throws(() => prepareRelease("1.2.3", undefined, ""));
});

test("invalid versions and shell-shaped values never become release metadata", () => {
	for (const version of ["$(echo bad)", "`echo bad`", '1.2.3"; echo bad', "1.2.3\nother=value", "1.2.3\n", " 1.2.3", "01.2.3", "1.2.3-01", undefined]) {
		assert.throws(() => prepareRelease(version, "refs/heads/main", "abcdef0123"));
	}
});

test("CLI writes release metadata from the checkout and writes nothing for unsupported refs", () => {
	const directory = mkdtempSync(path.join(tmpdir(), "prepare-release-cli-"));
	const output = path.join(directory, "github-output");
	const script = path.join(__dirname, "prepare-release.cjs");
	const git = (...args) => execFileSync("git",
		["-c", "user.name=test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false", ...args],
		{ cwd: directory, encoding: "utf8" }).trim();
	const run = (ref) => {
		writeFileSync(output, "");
		execFileSync(process.execPath, [script],
			{ cwd: directory, env: { ...process.env, GITHUB_REF: ref, GITHUB_OUTPUT: output }, stdio: "pipe" });
		return readFileSync(output, "utf8");
	};
	try {
		writeFileSync(path.join(directory, "package.json"), JSON.stringify({ version: "1.2.3" }));
		writeFileSync(path.join(directory, ".nvmrc"), "20.11.1\n");
		git("init", "-q");
		git("commit", "-q", "--no-verify", "--allow-empty", "-m", "test");
		const sha = git("rev-parse", "HEAD");
		assert.equal(run("refs/heads/main"), `version=1.2.3-main.g${sha.slice(0, 7)}\ntag=next\nnode-version=20.11.1\n`);
		assert.equal(run("refs/heads/hotfix/test"), "version=1.2.3\ntag=hotfix\nnode-version=20.11.1\n");
		assert.equal(run("refs/tags/v1.2.3"), "version=1.2.3\ntag=latest\nnode-version=20.11.1\n");
		assert.throws(() => run("refs/heads/feature/test"));
		assert.equal(readFileSync(output, "utf8"), "");
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
});

function assertPullRequestPackageCheck(workflow) {
	workflow = workflow.replace(/\r\n/g, "\n");
	const job = workflow.match(/^  release-package:\n([\s\S]*?)(?=^  [a-z-]+:\n|(?![\s\S]))/m)?.[1];
	assert.ok(job, "release-package job exists");
	assert.match(job, /permissions:\n      contents: read/);
	assert.match(job, /persist-credentials: false/);
	assert.match(job, /run: npm ci --ignore-scripts/);
	assert.match(job, /npm pack --ignore-scripts --json/);
	assert.match(job, /package\/lib\/index\.js/);
	assert.match(job, /run: GITHUB_REF=refs\/heads\/main node \.github\/scripts\/prepare-release\.cjs/);
	assert.match(job, /run: npm version "\$PACKAGE_VERSION" --no-git-tag-version --ignore-scripts/);
	assert.match(job, /PACKAGE_VERSION: \$\{\{ steps\.release\.outputs\.version \}\}\n        run: \|\n          tarball=/);
	assert.match(job, /test "\$packed_version" = "\$PACKAGE_VERSION"/);
	assert.ok(job.indexOf("npm ci --ignore-scripts") < job.indexOf("npm pack --ignore-scripts"));
	assert.ok(job.indexOf("npm version") < job.indexOf("npm pack --ignore-scripts"));
}

test("pull request CI packs the release tarball the same way as the release build", () => {
	const workflow = readFileSync(path.join(__dirname, "../workflows/pull-request.yml"), "utf8").replace(/\r\n/g, "\n");
	assert.doesNotThrow(() => assertPullRequestPackageCheck(workflow));
	assert.throws(() => assertPullRequestPackageCheck(workflow.replace("  release-package:\n", "  other-job:\n")));
	assert.throws(() => assertPullRequestPackageCheck(workflow.replace(/(release-package:[\s\S]*?)run: npm ci --ignore-scripts/, "$1run: npm install")));
	assert.throws(() => assertPullRequestPackageCheck(workflow.replace("package/lib/index.js", "package/")));
	assert.throws(() => assertPullRequestPackageCheck(workflow.replace('test "$packed_version" = "$PACKAGE_VERSION"', 'test "$packed_version" = "$(node -p "require(\'./package.json\').version")"')), "the tarball must match the metadata version");
	assert.throws(() => assertPullRequestPackageCheck(workflow.replace(/      - name: Set main prerelease version\n[\s\S]*?(?=\n      - name: Pack)/, "")));
});

function assertReleaseWorkflowWiring(workflow) {
	workflow = workflow.replace(/\r\n/g, "\n");
	const build = workflow.match(/^  build:\n([\s\S]*?)(?=^  publish:)/m)?.[1];
	const publish = workflow.match(/^  publish:\n([\s\S]*?)(?=^  github-release:)/m)?.[1];
	const betaRelease = workflow.match(/^  beta-github-release:\n([\s\S]*)$/m)?.[1];
	const permissions = workflow.match(/^permissions:\n((?:  [^\n]*\n)+)/m)?.[1];
	assert.ok(build, "build job exists");
	assert.ok(publish, "publish job exists");
	assert.ok(betaRelease, "beta release job exists");
	assert.equal(permissions?.trim(), "contents: read");
	assert.match(workflow, /^concurrency:\n  group: npm-release-\$\{\{ github\.ref \}\}\n  queue: max/m);
	const notesStep = build.indexOf("- name: Validate stable release notes");
	const installStep = build.indexOf("- name: Install packages");
	const versionStep = build.match(/- name: Set main prerelease version\n([\s\S]*?)(?=\n      - name:)/)?.[1];
	assert.ok(notesStep >= 0 && notesStep < installStep);
	assert.ok(versionStep);
	assert.match(versionStep, /if: github\.ref == 'refs\/heads\/main'/);
	assert.match(versionStep, /run: npm version "\$PACKAGE_VERSION" --no-git-tag-version/);
	assert.ok(build.indexOf("- name: Set main prerelease version") < installStep);
	assert.match(build, /run: node \.github\/scripts\/prepare-release\.cjs/);
	assert.match(build, /if: \$\{\{ startsWith\(github\.ref, 'refs\/tags\/v'\) \}\}\n        env:\n          PACKAGE_VERSION:/);
	assert.match(build, /run: bash \.github\/scripts\/validate-release-notes\.sh CHANGELOG\.md "\$PACKAGE_VERSION"/);
	assert.match(build, /package-version: \$\{\{ steps\.release\.outputs\.version \}\}/);
	assert.match(build, /run: npm ci --ignore-scripts/);
	assert.match(build, /npm pack --ignore-scripts/);
	assert.ok(build.indexOf("Prepare release metadata") < build.indexOf("Install packages"));
	assert.match(build, /uses: actions\/checkout@[0-9a-f]{40} # v[0-9.]+\n        with:\n          persist-credentials: false/);
	assert.doesNotMatch(build, /id-token:\s*write/);
	assert.match(publish, /needs: build/);
	assert.match(publish, /id-token:\s*write/);
	assert.match(publish, /package-version: \$\{\{ needs\.build\.outputs\.package-version \}\}/);
	assert.match(publish, /RELEASE_TARBALL: \$\{\{ needs\.build\.outputs\.release-tarball \}\}/);
	assert.match(publish, /NPM_DIST_TAG: \$\{\{ needs\.build\.outputs\.dist-tag \}\}/);
	assert.match(publish, /uses: actions\/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020 # v4\.4\.0/);
	assert.match(publish, /run: npx npm@11\.12\.1 publish "\$RELEASE_TARBALL" --ignore-scripts --provenance --tag "\$NPM_DIST_TAG" --access public/);
	assert.doesNotMatch(publish, /npm (?:ci|install|run|pack)/);
	assert.match(betaRelease, /needs: publish/);
	assert.match(betaRelease, /github\.ref == 'refs\/heads\/main'/);
	assert.match(betaRelease, /tag_name: v\$\{\{ needs\.publish\.outputs\.package-version \}\}/);
	assert.match(betaRelease, /target_commitish: \$\{\{ github\.sha \}\}/);
	assert.match(workflow, /if bash \.github\/scripts\/validate-release-notes\.sh CHANGELOG\.md "\$VERSION" RELEASE_NOTES\.md; then/);
	assert.match(build, /test "\$\(tar -xOzf "\$tarball" package\/package\.json \| jq -r '\.version'\)" = "\$PACKAGE_VERSION"/);
}

test("workflow routes prepared artifacts without build credentials", () => {
	const workflow = readFileSync(path.join(__dirname, "../workflows/npm-release.yml"), "utf8").replace(/\r\n/g, "\n");
	assert.doesNotThrow(() => assertReleaseWorkflowWiring(workflow));
	assert.throws(() => assertReleaseWorkflowWiring(workflow.replace("node .github/scripts/prepare-release.cjs", "true")));
	assert.throws(() => assertReleaseWorkflowWiring(workflow.replace("--tag \"$NPM_DIST_TAG\"", "--tag latest")));
	assert.throws(() => assertReleaseWorkflowWiring(workflow.replace("permissions:\n  contents: read", "permissions:\n  contents: read\n  id-token: write")));
	assert.throws(() => assertReleaseWorkflowWiring(workflow.replace("NPM_DIST_TAG: ${{ needs.build.outputs.dist-tag }}", "NPM_DIST_TAG: latest")));
	assert.throws(() => assertReleaseWorkflowWiring(workflow.replaceAll("actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020", "actions/setup-node@v4")));
	assert.throws(() => assertReleaseWorkflowWiring(workflow.replace("run: npm ci --ignore-scripts", "run: npm ci")));
	assert.throws(() => assertReleaseWorkflowWiring(workflow.replace(/      - name: Set main prerelease version[\s\S]*?(?=\n      - name: Install packages\n)/, "")));
	assert.throws(() => assertReleaseWorkflowWiring(workflow.replace("target_commitish: ${{ github.sha }}", "")));
	assert.throws(() => assertReleaseWorkflowWiring(workflow.replace("if: ${{ startsWith(github.ref, 'refs/tags/v') }}", "")));
	assert.throws(() => assertReleaseWorkflowWiring(workflow.replace("  queue: max\n", "")));
	assert.throws(() => assertReleaseWorkflowWiring(workflow.replace("persist-credentials: false", "persist-credentials: true")));
});

test("stable release notes must contain a non-empty version section", () => {
	const directory = mkdtempSync(path.join(tmpdir(), "prepare-release-"));
	const changelog = path.join(directory, "CHANGELOG.md");
	const validator = path.join(__dirname, "validate-release-notes.sh");
	try {
		writeFileSync(changelog, "## [1.2.3] - 2026-12-08\n### Fixed\n- Release note.\n\n## [Unreleased]\n");
		assert.doesNotThrow(() => execFileSync("bash", [validator, changelog, "1.2.3"]));
		writeFileSync(changelog, "## [1.2.3] - 2026-12-08\n### Fixed\n\n## [Unreleased]\n");
		assert.throws(() => execFileSync("bash", [validator, changelog, "1.2.3"]));
		writeFileSync(changelog, "## [1.2.3] - 2026-12-08\n\n## [Unreleased]\n");
		assert.throws(() => execFileSync("bash", [validator, changelog, "1.2.3"]));
		writeFileSync(changelog, "## [1.2.3] - 2026-12-08\n### Fixed\n<!-- TODO -->\n\n## [Unreleased]\n");
		assert.throws(() => execFileSync("bash", [validator, changelog, "1.2.3"]), "comment-only notes are not visible");
		writeFileSync(changelog, "## [1.2.3] - 2026-12-08\n<!--\n- Hidden note.\n-->\n\n## [Unreleased]\n- Next note.\n");
		assert.throws(() => execFileSync("bash", [validator, changelog, "1.2.3"]), "multiline comments are not visible");
		writeFileSync(changelog, "## [1.2.3] - 2026-12-08\n   ### Fixed\n\n## [Unreleased]\n- Next note.\n");
		assert.throws(() => execFileSync("bash", [validator, changelog, "1.2.3"]), "indented headings are not notes");
		writeFileSync(changelog, "## [1.2.3] - 2026-12-08\n<!--\n## [0.0.1]\n-->\n- Note after a commented heading.\n\n## [Unreleased]\n");
		assert.doesNotThrow(() => execFileSync("bash", [validator, changelog, "1.2.3"]), "a heading inside a comment does not end the section");
		writeFileSync(changelog, "## [1.2.3] - 2026-12-08\n[issue]: https://example.com/123\n<hr>\n\n## [Unreleased]\n- Next note.\n");
		assert.throws(() => execFileSync("bash", [validator, changelog, "1.2.3"]), "reference definitions and HTML tags are not visible notes");
		writeFileSync(changelog, "## [1.2.3] - 2026-12-08\n<!-- TODO -->\n### Fixed\n- Release note.\n\n## [Unreleased]\n");
		assert.doesNotThrow(() => execFileSync("bash", [validator, changelog, "1.2.3"]));
		writeFileSync(changelog, "<!--\n## [1.2.3] - 2026-12-08\n- Hidden release note\n-->\n\n## [Unreleased]\n");
		assert.throws(() => execFileSync("bash", [validator, changelog, "1.2.3"]), "a heading inside a comment is not a release section");
		writeFileSync(changelog, "## [1.2.3] - 2026-12-08\n---\n\n## [Unreleased]\n");
		assert.throws(() => execFileSync("bash", [validator, changelog, "1.2.3"]), "markup-only notes are not visible");
		const notes = path.join(directory, "RELEASE_NOTES.md");
		writeFileSync(changelog, "<!--\n## [1.2.3] - 2026-12-08\n- Hidden release note\n-->\n## [1.2.3] - 2026-12-08\n### Fixed\n<!-- TODO\n## [0.0.1]\n-->\n- Visible release note.\n- Second visible note.\n\n## [1.2.2]\n- Older note.\n");
		execFileSync("bash", [validator, changelog, "1.2.3", notes]);
		const extracted = readFileSync(notes, "utf8");
		assert.match(extracted, /- Visible release note\.\n- Second visible note\./);
		assert.doesNotMatch(extracted, /Hidden|TODO|Older|## \[/);
		writeFileSync(changelog, "<!--\n## [1.2.3] - 2026-12-08\n- Hidden release note\n-->\n");
		assert.throws(() => execFileSync("bash", [validator, changelog, "1.2.3", notes]), "the extractor rejects a commented-out section");
		assert.equal(readFileSync(notes, "utf8"), "", "the extractor writes no hidden notes");
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
});
