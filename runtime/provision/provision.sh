#!/usr/bin/env bash
# TBI Lab classic-ESP32 runtime (R1) — reproducible provisioning.
#
# Builds everything the runtime needs from pinned sources into ONE directory,
# $TBI_RUNTIME_HOME (default: ${XDG_DATA_HOME:-$HOME/.local/share}/tbi-lab-runtime). Nothing is
# read from, or written to, any other developer-specific location.
#
#   runtime/provision/provision.sh check        # host prerequisites only
#   runtime/provision/provision.sh qemu         # fetch pinned Espressif QEMU, apply patches, build, install
#   runtime/provision/provision.sh arduino      # pinned arduino-cli + arduino-esp32 core
#   runtime/provision/provision.sh arduino-avr  # the Arduino Uno build home (arduino-cli + arduino:avr core)
#   runtime/provision/provision.sh micropython  # pinned MicroPython image
#   runtime/provision/provision.sh mpy-cross    # the interpreter's compiler (Build syntax check)
#   runtime/provision/provision.sh micropython-tools  # the MicroPython build home (tbi-mklfs, mpy-cross, image)
#   runtime/provision/provision.sh firmware [name...]  # build the runtime test firmware (all, or the named sketches)
#   runtime/provision/provision.sh all          # all of the above, in order
#   runtime/provision/provision.sh env          # print the environment the runtime tests use
#
# This is deliberately NOT part of the product CI (heavy: see docs/runtime/R1-REPORT.md for disk
# and time). The runtime release gate is `npm run test:runtime`, run after provisioning.

set -euo pipefail
shopt -s nullglob

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$HERE/../.." && pwd)"
# shellcheck source=versions.env
source "$HERE/versions.env"

RT="${TBI_RUNTIME_HOME:-${XDG_DATA_HOME:-$HOME/.local/share}/tbi-lab-runtime}"
mkdir -p "$RT"/{src,build,logs,artifacts}

log() { printf '[provision %s] %s\n' "$(date -u +%H:%M:%S)" "$*" >&2; }
die() { log "ERROR: $*"; exit 1; }
sha256() { sha256sum "$1" | cut -d' ' -f1; }

# The runtime identity: the upstream commit plus every carried patch, in order. A different patch
# set is a different runtime version (it can legitimately change timelines, ADR-007).
runtime_id() {
  {
    echo "$QEMU_COMMIT"
    for p in "$REPO"/runtime/qemu/patches/*.patch; do sha256 "$p"; done
  } | sha256sum | cut -c1-16
}

cmd_check() {
  local missing=()
  for tool in git gcc g++ make ninja pkg-config python3 flex bison curl sha256sum tar; do
    command -v "$tool" >/dev/null || missing+=("$tool")
  done
  # slirp: the Espressif tree builds net/slirp.c unconditionally (found in R1).
  for lib in glib-2.0 pixman-1 zlib slirp; do
    pkg-config --exists "$lib" || missing+=("pkg-config:$lib")
  done
  command -v libgcrypt-config >/dev/null || pkg-config --exists libgcrypt || missing+=("libgcrypt")
  python3 -c 'import venv' 2>/dev/null || missing+=("python3-venv")
  if ((${#missing[@]})); then
    log "missing host prerequisites: ${missing[*]}"
    log "Debian/Ubuntu: sudo apt-get install build-essential git ninja-build pkg-config python3 python3-venv flex bison curl libglib2.0-dev libpixman-1-dev libgcrypt20-dev libslirp-dev zlib1g-dev"
    exit 1
  fi
  log "host prerequisites present ($(uname -m), $(nproc) CPU)"
}

cmd_qemu() {
  cmd_check
  local src="$RT/src/qemu-$QEMU_COMMIT"
  if [[ ! -d "$src/.git" ]]; then
    log "fetching $QEMU_REPO @ $QEMU_COMMIT ($QEMU_TAG)"
    rm -rf "$src.tmp" && mkdir -p "$src.tmp"
    git -C "$src.tmp" init -q
    git -C "$src.tmp" remote add origin "$QEMU_REPO"
    git -C "$src.tmp" fetch -q --depth 1 origin "$QEMU_COMMIT"
    git -C "$src.tmp" -c advice.detachedHead=false checkout -q FETCH_HEAD
    mv "$src.tmp" "$src"
  fi
  local head
  head="$(git -C "$src" rev-parse HEAD)"
  [[ "$head" == "$QEMU_COMMIT" ]] || die "source is at $head, expected $QEMU_COMMIT"
  log "source verified at $QEMU_COMMIT"

  local id; id="$(runtime_id)"
  local work="$RT/build/work-$id" prefix="$RT/qemu-$id"
  if [[ -x "$prefix/bin/qemu-system-xtensa" ]]; then
    log "runtime $id already installed at $prefix"
  else
    log "preparing patched tree for runtime $id"
    rm -rf "$work" && mkdir -p "$work"
    git -C "$src" worktree prune
    git -C "$src" archive --format=tar HEAD | tar -x -C "$work"
    for p in "$REPO"/runtime/qemu/patches/*.patch; do
      [[ -e "$p" ]] || continue
      log "applying $(basename "$p")"
      patch -d "$work" -p1 --forward --quiet < "$p" || die "patch failed: $p"
    done
    log "configuring (xtensa-softmmu only)"
    mkdir -p "$work/build"
    (cd "$work/build" && ../configure \
      --prefix="$prefix" \
      --target-list=xtensa-softmmu \
      --enable-gcrypt \
      --disable-user --disable-docs --disable-tools --disable-capstone \
      --disable-sdl --disable-gtk --disable-vnc --disable-opengl \
      --disable-debug-info --disable-werror \
      >"$RT/logs/qemu-configure-$id.log" 2>&1) || die "configure failed: $RT/logs/qemu-configure-$id.log"
    log "building (this is the long step on a small host)"
    local t0=$SECONDS
    ninja -C "$work/build" qemu-system-xtensa >"$RT/logs/qemu-build-$id.log" 2>&1 ||
      die "build failed: $RT/logs/qemu-build-$id.log"
    log "built in $((SECONDS - t0)) s"
    ninja -C "$work/build" install >"$RT/logs/qemu-install-$id.log" 2>&1 || die "install failed"
    # Sprint 12 (ADR-011 §5): the bridge capabilities this build implements, from the patched
    # source itself (a v1 bridge has none). The build service reads them from runtime.json.
    local caps
    caps="$(sed -n 's/^#define TBI_BRIDGE_CAPS "\(.*\)"$/\1/p' "$work/hw/misc/tbi_bridge.c")"
    caps="$(tr ',' '\n' <<<"$caps" | sed '/^$/d;/^-$/d' | sed 's/.*/"&"/' | paste -sd, -)"
    {
      echo "{"
      echo "  \"runtimeId\": \"$id\","
      echo "  \"upstream\": \"$QEMU_REPO\","
      echo "  \"tag\": \"$QEMU_TAG\","
      echo "  \"commit\": \"$QEMU_COMMIT\","
      echo "  \"capabilities\": [${caps}],"
      echo "  \"patches\": ["
      local first=1
      for p in "$REPO"/runtime/qemu/patches/*.patch; do
        [[ -e "$p" ]] || continue
        ((first)) || echo ","
        printf '    { "file": "%s", "sha256": "%s" }' "$(basename "$p")" "$(sha256 "$p")"
        first=0
      done
      echo ""
      echo "  ],"
      echo "  \"builtAt\": \"$(date -u +%Y-%m-%dT%H:%M:%SZ)\","
      echo "  \"host\": \"$(uname -m)\""
      echo "}"
    } >"$prefix/runtime.json"
    # GPL: the exact corresponding source (upstream tree + patches) is kept next to the binary.
    mkdir -p "$prefix/share/tbi-lab-runtime/source"
    cp "$REPO"/runtime/qemu/patches/*.patch "$prefix/share/tbi-lab-runtime/source/" 2>/dev/null || true
    cp "$work/COPYING" "$work/LICENSE" "$prefix/share/tbi-lab-runtime/source/" 2>/dev/null || true
  fi
  ln -sfn "qemu-$id" "$RT/qemu-current"
  log "qemu ready: $RT/qemu-current -> qemu-$id"
}

arduino_cli() { "$RT/arduino/bin/arduino-cli" --config-file "$RT/arduino/arduino-cli.yaml" "$@"; }

cmd_arduino() {
  local arch
  case "$(uname -m)" in aarch64 | arm64) arch=ARM64 ;; x86_64) arch=64bit ;; *) die "unsupported host $(uname -m)" ;; esac
  local tarball="arduino-cli_${ARDUINO_CLI_VERSION}_Linux_${arch}.tar.gz"
  local base="https://downloads.arduino.cc/arduino-cli"
  mkdir -p "$RT/arduino"/{bin,data,downloads,user}
  if [[ ! -x "$RT/arduino/bin/arduino-cli" ]]; then
    log "downloading arduino-cli $ARDUINO_CLI_VERSION"
    curl -fsSL -o "$RT/downloads-$tarball" "$base/$tarball"
    local pin="ARDUINO_CLI_SHA256_Linux_${arch}" want
    want="${!pin:-}"
    [[ -n "$want" && "$(sha256 "$RT/downloads-$tarball")" == "$want" ]] || die "arduino-cli checksum mismatch"
    tar -xzf "$RT/downloads-$tarball" -C "$RT/arduino/bin" arduino-cli
    rm -f "$RT/downloads-$tarball"
  fi
  cat >"$RT/arduino/arduino-cli.yaml" <<YAML
board_manager:
  additional_urls:
    - $ARDUINO_ESP32_INDEX
directories:
  data: $RT/arduino/data
  downloads: $RT/arduino/downloads
  user: $RT/arduino/user
YAML
  if ! arduino_cli core list 2>/dev/null | grep -q "^esp32:esp32 *$ARDUINO_ESP32_VERSION"; then
    log "installing arduino-esp32 $ARDUINO_ESP32_VERSION (large download)"
    arduino_cli core update-index >"$RT/logs/arduino-index.log" 2>&1
    arduino_cli core install "esp32:esp32@$ARDUINO_ESP32_VERSION" >"$RT/logs/arduino-core.log" 2>&1 ||
      die "core install failed: $RT/logs/arduino-core.log"
  fi
  log "arduino ready: $(arduino_cli version) / esp32:esp32@$ARDUINO_ESP32_VERSION"
}

# PLAN-UNO Phase 3: the Arduino Uno build home $RT/arduino-avr (bin/arduino-cli, data/, downloads/),
# separate from the ESP32 home, so nothing of the ESP32 profile can change. Built in a staging
# directory and moved into place only when every check passed: the arduino-cli tarball, EVERY
# downloaded archive (exactly the pinned set of versions.env, each with its pinned sha256) and every
# installed file the profile record pins. The archives stay in downloads/, so a later run needs no
# network; a failed run leaves the previous home (or none) and the ESP32 home untouched.
avr_pins() {
  local v="ARDUINO_AVR_ARCHIVES_$1"
  [[ -n "${!v:-}" ]] || die "no archive pins for host $1 in versions.env"
  # shellcheck disable=SC2086
  printf '%s\n' $ARDUINO_AVR_ARCHIVES_ANY ${!v}
}

avr_check_archives() {
  local pins="$1" dir="$2" f name want
  for f in "$dir"/*; do
    name="$(basename "$f")"
    [[ -f "$f" && ! -L "$f" ]] || die "unexpected entry $name among the downloaded archives"
    want="$(awk -F= -v n="$name" '$1 == n { print $2 }' <<<"$pins")"
    [[ -n "$want" ]] || die "archive $name has no sha256 pin in versions.env"
    [[ "$(sha256 "$f")" == "$want" ]] || die "archive $name does not match its pin"
  done
  while IFS='=' read -r name want; do
    [[ -n "$name" ]] || continue
    [[ -f "$dir/$name" ]] || die "pinned archive $name was not downloaded"
  done <<<"$pins"
}

# The record's installed-file pins for this host (files + trees), checked with the same rules as
# the build service's verifyToolchain (runtime/builder/arduinoAvr.ts).
avr_check_files() {
  local home="$1" key="$2"
  python3 -I - "$home" "$key" "$REPO/runtime/builder/profiles/uno-avr-$ARDUINO_AVR_VERSION.json" <<'PY' || die "installed AVR toolchain does not match the profile record"
import hashlib, json, os, stat, sys
home, key, path = sys.argv[1:4]
rec = json.load(open(path))
def sha(p):
    return hashlib.sha256(open(p, 'rb').read()).hexdigest()
def tree(root):
    lines = []
    for d, dirs, files in os.walk(root):
        for n in dirs + files:
            p = os.path.join(d, n)
            m = os.lstat(p).st_mode
            if stat.S_ISDIR(m):
                continue
            if not stat.S_ISREG(m):
                sys.exit(f'not a regular file: {os.path.relpath(p, home)}')
            lines.append(f'{sha(p)}  {os.path.relpath(p, root)}\n')
    return hashlib.sha256(''.join(sorted(lines)).encode()).hexdigest()
bad = [r for r, w in rec['files'].get(key, {}).items() if sha(os.path.join(home, r)) != w]
bad += [r for r, w in rec['trees'].get(key, {}).items() if tree(os.path.join(home, r)) != w]
if not rec['files'].get(key):
    sys.exit(f'no pins for {key}')
if bad:
    sys.exit('mismatch: ' + ', '.join(bad))
PY
}

cmd_arduino_avr() {
  local arch key
  case "$(uname -m)" in aarch64 | arm64) arch=ARM64 key=arm64 ;; x86_64) arch=64bit key=x64 ;; *) die "unsupported host $(uname -m)" ;; esac
  local pins; pins="$(avr_pins "$arch")"
  local home="$RT/arduino-avr" stage="$RT/arduino-avr.new"
  rm -rf "$stage"
  mkdir -p "$stage"/{bin,data,downloads/packages,user}
  # Offline cache: the kept archives of an earlier run (each checked again below).
  if [[ -d "$home/downloads" ]]; then cp -a "$home/downloads/." "$stage/downloads/"; fi
  for f in package_index.json package_index.json.sig; do
    if [[ -f "$home/data/$f" ]]; then cp -a "$home/data/$f" "$stage/data/"; fi
  done
  local tarball="arduino-cli_${ARDUINO_CLI_VERSION}_Linux_${arch}.tar.gz"
  local pin="ARDUINO_CLI_SHA256_Linux_${arch}"
  local want="${!pin:-}"
  [[ -n "$want" ]] || die "no arduino-cli pin for $arch"
  if [[ ! -f "$stage/downloads/$tarball" || "$(sha256 "$stage/downloads/$tarball")" != "$want" ]]; then
    log "downloading arduino-cli $ARDUINO_CLI_VERSION"
    curl -fsSL -o "$stage/downloads/$tarball" "https://downloads.arduino.cc/arduino-cli/$tarball"
  fi
  [[ "$(sha256 "$stage/downloads/$tarball")" == "$want" ]] || die "arduino-cli checksum mismatch"
  tar -xzf "$stage/downloads/$tarball" -C "$stage/bin" arduino-cli
  # No extra board manager URLs: the default, signed Arduino index only.
  cat >"$stage/arduino-cli.yaml" <<YAML
directories:
  data: $stage/data
  downloads: $stage/downloads
  user: $stage/user
YAML
  local cli=("$stage/bin/arduino-cli" --config-file "$stage/arduino-cli.yaml")
  if [[ ! -f "$stage/data/package_index.json" ]]; then
    "${cli[@]}" core update-index >"$RT/logs/arduino-avr-index.log" 2>&1 || die "index update failed: $RT/logs/arduino-avr-index.log"
  fi
  log "installing $ARDUINO_AVR_CORE@$ARDUINO_AVR_VERSION"
  "${cli[@]}" core install "$ARDUINO_AVR_CORE@$ARDUINO_AVR_VERSION" >"$RT/logs/arduino-avr-core.log" 2>&1 ||
    die "core install failed: $RT/logs/arduino-avr-core.log"
  avr_check_archives "$pins" "$stage/downloads/packages"
  # The build service brings its own configuration per job; this file served provisioning only.
  rm -f "$stage/arduino-cli.yaml"
  avr_check_files "$stage" "$key"
  rm -rf "$home"
  mv "$stage" "$home"
  log "arduino-avr ready: $home ($("$home/bin/arduino-cli" version) / $ARDUINO_AVR_CORE@$ARDUINO_AVR_VERSION)"
}

cmd_micropython() {
  local out="$RT/downloads-micropython.bin"
  if [[ ! -f "$out" || "$(sha256 "$out")" != "$MICROPYTHON_SHA256" ]]; then
    log "downloading MicroPython"
    curl -fsSL -o "$out" "$MICROPYTHON_URL"
  fi
  [[ "$(sha256 "$out")" == "$MICROPYTHON_SHA256" ]] || die "MicroPython checksum mismatch"
  # QEMU boots a single 4 MB flash image; the release blob belongs at offset 0x1000.
  local img="$RT/build/micropython-4mb.bin"
  python3 - "$out" "$img" <<'PY'
import sys
blob = open(sys.argv[1], 'rb').read()
img = bytearray(b'\xff' * (4 * 1024 * 1024))
img[0x1000:0x1000 + len(blob)] = blob
open(sys.argv[2], 'wb').write(img)
PY
  store_artifact "$img" micropython
}

micropython_src_tar() {
  local tar="$RT/downloads-micropython-src.tar.xz"
  if [[ ! -f "$tar" || "$(sha256 "$tar")" != "$MICROPYTHON_SRC_SHA256" ]]; then
    log "downloading the MicroPython source release"
    curl -fsSL -o "$tar" "$MICROPYTHON_SRC_URL"
  fi
  [[ "$(sha256 "$tar")" == "$MICROPYTHON_SRC_SHA256" ]] || die "MicroPython source checksum mismatch"
  echo "$tar"
}

# Sprint 24 (M1): the interpreter's OWN compiler, mpy-cross, from the same pinned v1.29.0 source
# release as the image, into $RT/mpy-cross-1.29.0 (bin/mpy-cross + mpy-cross.json). The build
# service runs it in the build sandbox as a syntax check only (`-march=xtensawin`, the ESP32's
# native emitter, so @micropython.native/viper compile as on the board); the image keeps main.py as
# source. Reproducible: the version header is fixed (MICROPY_GIT_TAG, SOURCE_DATE_EPOCH = the
# release date) and host paths are mapped away, so two builds give the same bytes.
cmd_mpy_cross() {
  local tar; tar="$(micropython_src_tar)"
  local src="$RT/build/mpy-cross-src"
  rm -rf "$src" && mkdir -p "$src"
  tar -xJf "$tar" -C "$src" --strip-components=1 \
    micropython-1.29.0/mpy-cross micropython-1.29.0/py micropython-1.29.0/shared micropython-1.29.0/extmod
  env -i PATH=/usr/bin:/bin LANG=C.UTF-8 MICROPY_GIT_TAG=v1.29.0 MICROPY_GIT_HASH=release \
    SOURCE_DATE_EPOCH="$MPY_CROSS_SOURCE_DATE_EPOCH" \
    make -C "$src/mpy-cross" -j1 CFLAGS_EXTRA="-ffile-prefix-map=$src=/micropython-src" \
    >"$RT/logs/mpy-cross.log" 2>&1 || die "mpy-cross build failed: $RT/logs/mpy-cross.log"
  local out="$RT/mpy-cross-1.29.0"
  rm -rf "$out.tmp" && mkdir -p "$out.tmp/bin"
  cp "$src/mpy-cross/build/mpy-cross" "$out.tmp/bin/mpy-cross"
  chmod 0555 "$out.tmp/bin/mpy-cross"
  grep -a -q -F -e "$src" -e "$HOME/" "$out.tmp/bin/mpy-cross" && die "mpy-cross embeds a host path"
  {
    echo "{"
    echo "  \"micropython\": \"v1.29.0\","
    echo "  \"sourceSha256\": \"$MICROPYTHON_SRC_SHA256\","
    echo "  \"version\": \"$("$out.tmp/bin/mpy-cross" --version)\","
    echo "  \"sourceDateEpoch\": $MPY_CROSS_SOURCE_DATE_EPOCH,"
    echo "  \"compiler\": \"$(gcc --version | head -1)\","
    echo "  \"host\": \"$(uname -m)\","
    echo "  \"mpyCross\": \"$(sha256 "$out.tmp/bin/mpy-cross")\""
    echo "}"
  } >"$out.tmp/mpy-cross.json"
  rm -rf "$out" && mv "$out.tmp" "$out"
  log "mpy-cross at $out ($(sha256 "$out/bin/mpy-cross" | cut -c1-16))"
}

# Sprint 19B (MicroPython M1): the MicroPython build home, $RT/micropython (bound read-only into
# the build sandbox as /opt/tbi-micropython): bin/tbi-mklfs, compiled from runtime/micropython/
# against the interpreter's OWN littlefs (pinned source release), and the pinned interpreter image.
# Sprint 24: plus bin/mpy-cross (cmd_mpy_cross), the Build syntax check.
cmd_micropython_tools() {
  [[ -f "$RT/artifacts/micropython.bin" ]] || die "run 'provision.sh micropython' first"
  [[ -x "$RT/mpy-cross-1.29.0/bin/mpy-cross" ]] || die "run 'provision.sh mpy-cross' first"
  local tar; tar="$(micropython_src_tar)"
  local src="$RT/build/micropython-src"
  rm -rf "$src" && mkdir -p "$src"
  tar -xJf "$tar" -C "$src" --strip-components=1 micropython-1.29.0/lib/littlefs
  local home="$RT/micropython"
  rm -rf "$home.tmp" && mkdir -p "$home.tmp/bin" "$home.tmp/firmware"
  gcc -O2 -std=c99 -Wall -Wextra -Werror -I "$src/lib/littlefs" \
    -ffile-prefix-map="$src"=/micropython-src -ffile-prefix-map="$REPO"=/repo \
    -o "$home.tmp/bin/tbi-mklfs" "$REPO/runtime/micropython/tbi-mklfs.c" \
    "$src/lib/littlefs/lfs2.c" "$src/lib/littlefs/lfs2_util.c" || die "tbi-mklfs build failed"
  cp "$(readlink -f "$RT/artifacts/micropython.bin")" "$home.tmp/firmware/esp32-generic-1.29.0-4mb.bin"
  chmod 0444 "$home.tmp/firmware/esp32-generic-1.29.0-4mb.bin"
  cp "$RT/mpy-cross-1.29.0/bin/mpy-cross" "$home.tmp/bin/mpy-cross"
  {
    echo "{"
    echo "  \"micropython\": \"v1.29.0\","
    echo "  \"sourceSha256\": \"$MICROPYTHON_SRC_SHA256\","
    echo "  \"littlefs\": {"
    local first=1
    for f in lfs2.c lfs2.h lfs2_util.c lfs2_util.h; do
      ((first)) || echo ","
      printf '    "%s": "%s"' "$f" "$(sha256 "$src/lib/littlefs/$f")"
      first=0
    done
    echo ""
    echo "  },"
    echo "  \"tbiMklfsSource\": \"$(sha256 "$REPO/runtime/micropython/tbi-mklfs.c")\","
    echo "  \"tbiMklfs\": \"$(sha256 "$home.tmp/bin/tbi-mklfs")\","
    echo "  \"mpyCross\": \"$(sha256 "$home.tmp/bin/mpy-cross")\","
    echo "  \"image\": \"$(sha256 "$home.tmp/firmware/esp32-generic-1.29.0-4mb.bin")\""
    echo "}"
  } >"$home.tmp/micropython.json"
  rm -rf "$home" && mv "$home.tmp" "$home"
  log "MicroPython build home at $home (tbi-mklfs $(sha256 "$home/bin/tbi-mklfs" | cut -c1-16))"
}

# Content-addressed, read-only firmware store: $RT/artifacts/<sha256>.bin (+ a name link).
store_artifact() {
  local file="$1" name="$2" h
  h="$(sha256 "$file")"
  if [[ ! -f "$RT/artifacts/$h.bin" ]]; then
    cp "$file" "$RT/artifacts/$h.bin"
    chmod 0444 "$RT/artifacts/$h.bin"
  fi
  ln -sfn "$h.bin" "$RT/artifacts/$name.bin"
  log "artifact $name = $h"
}

cmd_firmware() {
  [[ -x "$RT/arduino/bin/arduino-cli" ]] || die "run 'provision.sh arduino' first"
  local esptool
  esptool="$(find "$RT/arduino/data/packages/esp32/tools/esptool_py" -maxdepth 2 -name esptool -type f | head -1)"
  [[ -x "$esptool" ]] || die "esptool not found in the arduino-esp32 tools"
  local core="$RT/arduino/data/packages/esp32/hardware/esp32/$ARDUINO_ESP32_VERSION"
  local dirs=("$REPO"/runtime/firmware/arduino/*/)
  if (($#)); then
    dirs=()
    for n in "$@"; do
      [[ -d "$REPO/runtime/firmware/arduino/$n" ]] || die "no firmware sketch $n"
      dirs+=("$REPO/runtime/firmware/arduino/$n/")
    done
  fi
  for dir in "${dirs[@]}"; do
    local name; name="$(basename "$dir")"
    local out="$RT/build/fw-$name"
    rm -rf "$out" && mkdir -p "$out"
    # Build in a canonical location and strip host paths from debug/assert strings, so the same
    # pins produce byte-identical firmware on any host (the release-gate hashes depend on it).
    local stage="/tmp/tbi-fw-build/$name"
    rm -rf "$stage" && mkdir -p "$stage" && cp -r "$dir"/. "$stage/"
    # Map the data directory the compiler actually sees: the one arduino-cli is configured with,
    # symlinks resolved (a symlinked $RT/arduino left host paths in the core's assert strings,
    # so those images did not reproduce elsewhere; found at the Sprint 12 clean build).
    local data
    data="$(readlink -f "$(arduino_cli config get directories.data 2>/dev/null || echo "$RT/arduino/data")")"
    local maps="-ffile-prefix-map=$data=/arduino-data -ffile-prefix-map=$RT/arduino/data=/arduino-data -ffile-prefix-map=$stage=/sketch -ffile-prefix-map=/tmp/tbi-fw-build=/build"
    log "building firmware $name ($ARDUINO_FQBN)"
    # Compile from the staging directory: DWARF records the working directory (DW_AT_comp_dir).
    (cd "$stage" && SOURCE_DATE_EPOCH="$FIRMWARE_SOURCE_DATE_EPOCH" arduino_cli compile --fqbn "$ARDUINO_FQBN" --build-path "/tmp/tbi-fw-build/.build-$name" \
      --build-property "compiler.c.extra_flags=$maps" \
      --build-property "compiler.cpp.extra_flags=$maps" \
      --output-dir "$out" "$stage") >"$RT/logs/fw-$name.log" 2>&1 || die "build failed: $RT/logs/fw-$name.log"
    local ino="$name.ino"
    "$esptool" --chip esp32 merge-bin --output "$out/$name-4mb.bin" --fill-flash-size 4MB \
      --flash-mode dio --flash-freq 40m --flash-size 4MB \
      0x1000 "$out/$ino.bootloader.bin" 0x8000 "$out/$ino.partitions.bin" \
      0xe000 "$core/tools/partitions/boot_app0.bin" 0x10000 "$out/$ino.bin" \
      >>"$RT/logs/fw-$name.log" 2>&1 || die "merge failed: $RT/logs/fw-$name.log"
    # A host path in the image makes it host-specific: refuse to store it.
    if grep -a -q -F -e "$data" -e "$RT" -e "$HOME/" "$out/$name-4mb.bin"; then
      die "firmware $name embeds a host path; not reproducible"
    fi
    store_artifact "$out/$name-4mb.bin" "$name"
  done
}

cmd_env() {
  echo "export TBI_RUNTIME_HOME=$RT"
  echo "export TBI_QEMU=$RT/qemu-current/bin/qemu-system-xtensa"
  echo "export TBI_ARTIFACTS=$RT/artifacts"
}

case "${1:-}" in
  check) cmd_check ;;
  qemu) cmd_qemu ;;
  arduino) cmd_arduino ;;
  arduino-avr) cmd_arduino_avr ;;
  micropython) cmd_micropython ;;
  mpy-cross) cmd_mpy_cross ;;
  micropython-tools) cmd_micropython_tools ;;
  firmware) shift; cmd_firmware "$@" ;;
  all) cmd_qemu && cmd_arduino && cmd_micropython && cmd_mpy_cross && cmd_micropython_tools && cmd_firmware ;;
  env) cmd_env ;;
  *) sed -n '2,21p' "$0"; exit 2 ;;
esac
