# Releasing @microsoft/omnichannel-chat-sdk

## How npm Publishing Works

This package uses **GitHub Actions OIDC trusted publishing** — no npm tokens or secrets are needed. The `npm-release.yml` workflow handles everything.

The build job validates release metadata, installs with `npm ci --ignore-scripts`, and builds and packs the package. The publish job receives OIDC permission and publishes only that tarball.

Before changing the AMS pin, deploy the matching `iframe.html` and `iframe.min.js` to every origin in `regionBasedSupportedUrls`. After `npm run build:tsc`, run `node .github/scripts/check-ams-cdn.cjs`. The PR package job runs this check for changes to `package.json`, `AMSClientUtils.ts` or the check itself. The npm release build always runs it before packing. Each file must return HTTP 200 without a redirect. This checks availability, not the browser handshake.

For the AMS 1.0.0 upgrade, keep the breaking `frame-src` migration notice in the stable release notes. A regional failure does not switch the iframe to a different origin.

### Dev Versions (Automatic)

Every push to `main` automatically publishes a dev version to npm:

```
2.0.0-main.42.gabc1234
       ^^^^^^^^^^^^
       branch + short commit SHA (prepared locally)
```

- **npm dist-tag**: `next`
- **Install**: Use `npm install @microsoft/omnichannel-chat-sdk@next` for the current beta. Pin an exact version for reproducible builds.
- **Triggered by**: Any merge/push to the `main` branch

Main publishes do not change `latest`. A stable version tag publishes `latest`.

Earlier main builds used `latest`, so `latest` can still point to a `-main` prerelease. This workflow does not repair that. A maintainer must move `latest` back to the last stable version once, as a separately approved step:

```bash
npm dist-tag add @microsoft/omnichannel-chat-sdk@<last-stable-version> latest
```

After each main publish, the workflow creates a GitHub prerelease `vVERSION-main.RUN.gSHA` on that commit. The workflow run number comes first, so a newer main build always has a higher SemVer precedence than an older one. The `g` before the 7-character commit SHA keeps the identifier valid SemVer when the SHA has only digits. If `main` moved to a newer commit, or `next` already has a build from the same or a later run, the publish job skips the `next` publish and the GitHub prerelease. As a result, a re-run of an old build cannot move `next` backwards. It uses GitHub-generated notes and attaches no tarball. This workflow does not retag an existing version.

### Official Releases (Release PR and Tag)

Use an approved semantic version. In the examples below, replace `2.0.1` and `578` with the new version and pull-request number.

```bash
VERSION=2.0.1
PR_NUMBER=578
```

1. **Create a release branch from current `upstream/main`.**

   ```bash
   git fetch upstream
   git checkout -b "release/v$VERSION" upstream/main
   ```

2. **Set the version in `package.json` and `package-lock.json`.**

   ```bash
   npm version "$VERSION" --no-git-tag-version
   ```

3. **Finalize `CHANGELOG.md`.**

   Move all release entries below `## [$VERSION] - YYYY-MM-DD`. Keep a new `## [Unreleased]` section above that heading.

4. **Open a pull request.**

   Include `package.json`, `package-lock.json`, and `CHANGELOG.md`. Merge the pull request only after all required checks pass.

   The merge to `main` publishes a `VERSION-main.RUN.gSHA` prerelease with the npm `next` dist-tag. It does not publish to `latest`.

5. **Get the pull-request merge commit.**

   ```bash
   MERGE_SHA=$(gh pr view "$PR_NUMBER" --repo microsoft/omnichannel-chat-sdk --json mergeCommit --jq '.mergeCommit.oid')
   test -n "$MERGE_SHA"
   ```

6. **Get explicit approval for the stable release.**

7. **Create an annotated tag on that merge commit.**

   ```bash
   git fetch upstream --tags
   git tag -a "v$VERSION" "$MERGE_SHA" -m "Release v$VERSION"
   git push upstream "v$VERSION"
   ```

   The tag must equal `v` plus the version in `package.json`. The workflow rejects mismatched tags, prerelease tags, and versions with build metadata (`+`).

8. **Wait for the tag workflows.**

Do not use **Run workflow** for an official release. The pushed tag starts the npm and legacy artifact workflows.

The npm workflow publishes the package with `--tag latest`. Then it creates GitHub Release `v$VERSION` with notes and the published npm tarball.

### GitHub Release Notes

The workflow removes `v` from the tag. For example, it converts `v2.0.1` to `2.0.1`.

It finds `## [2.0.1]` in `CHANGELOG.md`. It copies that section until the next `## [` version heading.

The npm build requires a non-empty matching changelog section for each stable tag. The workflow uses that section as the GitHub Release body.

The workflow packs the package once. It publishes that `.tgz` file to npm and attaches the same file to the GitHub Release.

### Verifying a Publish

```bash
# Read the version selected by latest
npm view @microsoft/omnichannel-chat-sdk version

# Read all dist-tags
npm view @microsoft/omnichannel-chat-sdk dist-tags

# Check the official version
npm view "@microsoft/omnichannel-chat-sdk@$VERSION" version

# Check the GitHub Release and its asset
gh release view "v$VERSION" --repo microsoft/omnichannel-chat-sdk
```

### Tag Format

| Tag pattern | What publishes | npm dist-tag |
|-------------|---------------|--------------|
| `v*` (e.g. `v2.0.1`) | Release version from `package.json` | `latest` |
| Push to `main` | Beta version `X.Y.Z-main.<run>.g<sha>` | `next` |
| Push to `hotfix/*` | Hotfix version from `package.json` | `hotfix` |

Manual runs on other refs fail before dependency installation. Stable tags must match a stable semantic version in `package.json`.

### Hotfix Versions

For urgent fixes that need to ship against an older release (not `main`), use a hotfix branch:

1. **Create a hotfix branch** from the target commit:
   ```bash
   git checkout -b hotfix/<name> <base-commit-sha>
   ```

2. **Set the version** in `package.json` using prerelease format:
   ```
   "version": "1.11.7-hotfix.<name>.1"
   ```

3. **Apply the fix** (e.g., add a locale code, patch a bug).

4. **Commit and push** the hotfix branch to the upstream repo:
   ```bash
   git push upstream hotfix/<name>
   ```

5. The `npm-release.yml` workflow triggers on `hotfix/**` branches. On hotfix branches, main prerelease version preparation is **skipped** — the version in `package.json` is used as-is.

6. **Verify the publish**:
   ```bash
   npm view @microsoft/omnichannel-chat-sdk@1.11.7-hotfix.<name>.1
   ```

Do not create a `v*` tag for a hotfix prerelease. Tags that contain `-` (for example `v1.2.3-main.42.gabc1234`) do not start the npm or package release workflows, and the npm workflow also rejects prerelease versions, so they cannot move `latest`.

#### Hotfix Version Naming Convention

```
<base-version>-hotfix.<descriptor>.<iteration>
```

- `base-version`: The version the hotfix is based on (e.g., `1.11.7`)
- `descriptor`: Short kebab-case name for the fix (e.g., `enau`)
- `iteration`: Increment if multiple attempts are needed (start at `1`)

Example: `1.11.7-hotfix.enau.1`

### Important Notes

- **Published versions**: npm does not permit a second publish of the same version. Use a new version after npm accepts a bad publish.
- **Trusted publisher**: Configured on npmjs.com to trust `microsoft/omnichannel-chat-sdk` → `npm-release.yml`. No npm tokens needed.
- **Provenance**: All publishes include a signed provenance statement verifiable on npmjs.com.
- **Release notes**: Stable tags require a non-empty matching changelog section. Main prereleases use GitHub-generated notes.
- **Release asset**: Stable GitHub Releases contain the exact published npm tarball. Main prereleases do not attach a tarball.
