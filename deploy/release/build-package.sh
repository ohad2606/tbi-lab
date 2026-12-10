#!/usr/bin/env bash
# RC4 release package (preparation only, no deployment). Successor of the Sprint 13 / RC3 script
# docs/sprints/s13-evidence/release/build-package.sh (kept unchanged as RC3 evidence), with the
# same package layout, so an RC3 package and an RC4 package install and roll back the same way.
#
#   build-package.sh <profile.release.json> <commit> <out-dir> <build-time YYYY-MM-DDTHH:MM:SSZ>
#
# Differences from RC3 (packaging gate G2/G3):
# - Every release-relevant setting comes from the profile, validated against the source being
#   built (release-config.mjs: exactly the VITE_* settings the source reads, Active Minutes absent,
#   Report a Problem switches explicit and consistent, pinned Node/npm). Nothing is inherited:
#   npm ci and every build run under `env -i` with only PATH, HOME, LC_ALL and TZ added, and npm
#   reads no user or global npmrc (NPM_CONFIG_USERCONFIG / GLOBALCONFIG: two empty files beside it).
# - The profile and validator are read from the commit being built, not from this checkout.
# - The source is built beside the package (<out-dir>.src); the output does not depend on that
#   path (verified: two packages built at different paths are byte-identical, source maps included).
# - The effective configuration is recorded (build-config.json; configuration only, no secrets).
set -euo pipefail
[ $# -eq 4 ] || { echo "usage: $0 <profile> <commit> <out-dir> <build-time>" >&2; exit 2; }
profile_arg="$1"; ref="$2"; out="$3"; T="$4"
repo="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
R="$(git -C "$repo" rev-parse --verify "${ref}^{commit}")"
case "$out" in /*) ;; *) echo "out-dir must be absolute" >&2; exit 2 ;; esac
src="$out.src"

rm -rf "$out"; mkdir -p "$out"
git -C "$repo" worktree remove --force "$src" 2>/dev/null || true
rm -rf "$src"
git -C "$repo" worktree add --detach "$src" "$R" >/dev/null
trap 'git -C "$repo" worktree remove --force "$src" >/dev/null 2>&1 || true' EXIT
cd "$src"
test -z "$(git status --porcelain)"
profile="$src/deploy/release/$(basename "$profile_arg")"
[ -f "$profile" ] || { echo "profile $(basename "$profile_arg") is not in commit $R" >&2; exit 1; }

# The pinned build environment (validates the profile against this source first).
node deploy/release/release-config.mjs check "$profile" "$src" > "$out/build-config.json"
npmrc="$out.npmrc"; rm -rf "$npmrc"; mkdir -p "$npmrc"; : > "$npmrc/user.npmrc"; : > "$npmrc/global.npmrc"
mapfile -t ENV < <(node deploy/release/release-config.mjs env "$profile" "$src" "$R" "$T" "$npmrc")
[ "${#ENV[@]}" -gt 0 ]
base_env=("PATH=$PATH" "HOME=$HOME" "NPM_CONFIG_USERCONFIG=$npmrc/user.npmrc"
  "NPM_CONFIG_GLOBALCONFIG=$npmrc/global.npmrc" "LC_ALL=C" "TZ=UTC")

env -i "${base_env[@]}" npm ci --no-audit --no-fund > "$out/npm-ci.log" 2>&1
node deploy/release/signed-in-guard.mjs env app
env -i "${ENV[@]}" npm run build --workspace @tbi-lab/app > "$out/frontend-build.log" 2>&1
node deploy/release/signed-in-guard.mjs dist "$src/app/dist"
node deploy/dev-lab/verify-build.mjs local "$src/app/dist" "$R" > "$out/verify-build.log" 2>&1
node deploy/release/check-dist.mjs "$profile" "$src/app/dist" > "$out/check-dist.log" 2>&1

version="$(tr -d '[:space:]' < VERSION)"
env -i "${base_env[@]}" npm run --silent buildsvc:build
# Sprint 28: the AI provider service (inactive by default; its unit denies all IP traffic).
env -i "${base_env[@]}" npm run --silent assist:build
# RC6: the build-record rollback tool ships with the release it serves (runtime/builder/records.ts).
env -i "${base_env[@]}" npm run --silent records:build
env -i "${base_env[@]}" npx esbuild runtime/host/main.ts --bundle --platform=node --format=esm --target=node22 \
  --define:__TBI_RUNTIME_VERSION__="\"$version\"" --define:__TBI_RUNTIME_COMMIT__="\"$R\"" \
  --outfile=runtime/host/dist/session-host.mjs --log-level=warning
grep -q "$R" runtime/host/dist/session-host.mjs
# Phase C: a profile with the dedicated admin service (its `admin` section, release-config.mjs) ships its
# bundle beside the others, stamped like the Session Host (tbi-admin.service runs
# @BUNDLES@/admin-service.mjs, and on dev-lab @BUNDLES@ is the published services/). Profiles without it
# keep exactly their three service files.
admin_bundle=0
node -e 'process.exit(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).admin ? 0 : 1)' "$profile" && admin_bundle=1
if [ "$admin_bundle" = 1 ]; then
  env -i "${base_env[@]}" npx esbuild runtime/admin/main.ts --bundle --platform=node --format=esm --target=node22 \
    --define:__TBI_RUNTIME_VERSION__="\"$version\"" --define:__TBI_RUNTIME_COMMIT__="\"$R\"" \
    --outfile=runtime/admin/dist/admin-service.mjs --log-level=warning
  grep -q "$R" runtime/admin/dist/admin-service.mjs
  # TBI-022: the public sign-up intake ships with the admin service (the planned tbi-signup unit will run
  # @BUNDLES@/signup-intake.mjs; inert unless TBI_SIGNUP_INTAKE=1).
  env -i "${base_env[@]}" npx esbuild runtime/admin/signup/intake-main.ts --bundle --platform=node --format=esm --target=node22 \
    --outfile=runtime/admin/dist/signup-intake.mjs --log-level=warning
fi

# Admin app design §3: the same profiles also ship the TBI Admin app (admin-app/: static files for the
# admin-lab origin), built in the same pinned environment (it reads no build setting) and checked
# (check-admin-app.mjs: same-origin only, no service worker, no source maps). Reproducible like the
# frontend (G2: no build stamp, content-hashed assets); listed in MANIFEST.sha256.
pkg_dirs=(frontend services)
if [ "$admin_bundle" = 1 ]; then
  env -i "${ENV[@]}" npm run build --workspace @tbi-lab/admin-app > "$out/admin-app-build.log" 2>&1
  node deploy/release/check-admin-app.mjs "$src/admin-app/dist" > "$out/check-admin-app.log" 2>&1
  cp -a admin-app/dist "$out/admin-app"
  pkg_dirs+=(admin-app)
fi

cp -a app/dist "$out/frontend"
mkdir -p "$out/services"
cp runtime/host/dist/session-host.mjs runtime/builder/dist/build-service.mjs runtime/builder/dist/build-job.mjs \
  runtime/assist/dist/assist-service.mjs runtime/builder/dist/records-cli.mjs "$out/services/"
[ "$admin_bundle" = 0 ] || cp runtime/admin/dist/admin-service.mjs runtime/admin/dist/signup-intake.mjs "$out/services/"
(cd "$out" && find "${pkg_dirs[@]}" -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum > MANIFEST.sha256)
sha256sum package-lock.json runtime/firmware/artifacts.lock.json deploy/dev-lab/s8/policy.json \
  deploy/dev-lab/s8/policy.alpha.json deploy/dev-lab/s8/policy.beta.json \
  "deploy/release/$(basename "$profile")" > "$out/inputs.sha256"
echo "$R" > "$out/COMMIT"; echo "$version" > "$out/VERSION"; echo "$T" > "$out/BUILD_TIME"
node --version > "$out/node.version"; npm --version > "$out/npm.version"
echo "package $(basename "$out") done: $(sha256sum "$out/MANIFEST.sha256" | cut -c1-16)"
