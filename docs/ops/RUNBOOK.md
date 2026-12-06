# TBI Lab — operations runbook (dev-lab, staging, alpha)

Sprint 13 H6. Every command here was used in Sprint 12 Gates B/C, unless marked *(new)*.
Instances:

| Instance | Units | Sockets | Release links |
|---|---|---|---|
| dev-lab / alpha | `tbi-build`, `tbi-session-host`, `tbi-build-job@`, `tbi-qemu@` | `/run/tbi-build/api.sock`, `/run/tbi-runtime/api.sock` | backend `/srv/tbi-lab/services/current`, frontend `/srv/tbi-lab/dev-lab/current` |
| staging | `tbi-s8-build`, `tbi-s8-session-host`, `tbi-s8-build-job@`, `tbi-s8-qemu@` | `/run/tbi-s8-build/…`, `/run/tbi-s8-runtime/…` | bundles in `/srv/tbi-lab/s8-staging` |

Gate (dev-lab / alpha): Caddy :443 → oauth2-proxy (Google, email allowlist) → internal origin.
Production does not exist; nothing here touches it.

## 1. Health and state

```bash
sudo curl -s --unix-socket /run/tbi-runtime/api.sock http://x/health      # protocol, live sessions, runtime.commit
sudo cat /srv/tbi-lab/dev-lab/current/version.json                          # frontend commit
readlink -f /srv/tbi-lab/services/current                                   # backend release
sudo sed -n 's|^BindReadOnlyPaths=\(.*\):/opt/tbi-runtime$|\1|p' /etc/systemd/system/tbi-qemu@.service   # QEMU runtime
sudo python3 -c "import json;print(json.load(open('/etc/tbi/runtime.json'))['runtimeId'])"
systemctl is-active tbi-build tbi-session-host caddy oauth2-proxy
systemctl list-units 'tbi-qemu@*' --no-legend                               # live sessions (QEMU units)
bash ~/tbi-s12-rel/devlab-snapshot.sh                                       # full read-only fingerprint
```

Resources:
```bash
free -m; df -h /; uptime
systemctl show -p MemoryCurrent tbi-session-host tbi-build
journalctl -u tbi-session-host -u tbi-build --since -1h --no-pager | tail -50
```
Limits enforced by policy (`/etc/tbi/policy.json`): sessions refuse below 256 MB available memory
or 1 GB free disk. Keep ≥ 5 GB disk free (a deploy needs scratch space; FU-11-2).

## 2. Deploy (only with the gate approvals)

Order: backend → runtime → frontend (an older frontend on a newer host is safe; the reverse
refuses new parts explicitly).

| Step | Command | Verify |
|---|---|---|
| Back up | `B=/var/backups/tbi-lab/pre-<what>-$(date -u +%Y%m%dT%H%M%SZ)`; copy the 4 units, `50-tbi.rules`, `/etc/tbi`, both release links (Gate C pattern) | hashes recorded |
| Backend | new `/srv/tbi-lab/services/<sha>/` with the **staging-validated** bundles + `MANIFEST.json`; switch `services/current`; `systemctl restart tbi-build tbi-session-host` together | `/health` commit = `<sha>` |
| Runtime | `deploy/dev-lab/s8/switch-runtime.sh dev-lab <runtime dir>` (refuses with a live session) | prints `OK … in <ms>`; `/etc/tbi/runtime.json` id |
| Frontend | `deploy/dev-lab/publish-frontend.sh <sha>` (verifies and auto-rolls back) | "dev-lab now serves <sha>" |
| Checks | deployed suites without service restarts: `TBI_S8_INSTANCE=tbi … s11-deployed s8-qemu-tasks s8-deployed-policy s8-containment -t '^(?!.*(stale runtime health\|a restarted build service\|a restarted Session Host)).*$'` | all pass |

Never on dev-lab or alpha: the s8 cases that stop or restart services; `install.sh dev-lab` on an
existing instance (it rewrites policy and gate files); `publish.sh`.

## 3. Rollback (three scopes)

| Scope | Command | Time |
|---|---|---|
| Runtime | `deploy/dev-lab/s8/switch-runtime.sh dev-lab /home/ubuntu/tbi-s8-rt/qemu-33e35e4ac5e798d7` (v1) or the previous dir printed by the last switch | ≈ 1 s |
| Frontend | `sudo ln -sfn /srv/tbi-lab/dev-lab/<prev> /srv/tbi-lab/dev-lab/current.tmp && sudo mv -T /srv/tbi-lab/dev-lab/current.tmp /srv/tbi-lab/dev-lab/current` | instant |
| Full (to the pre-deploy backup) | the deploy's `rollback-*.sh` (Gate C: `docs/sprints/s12-evidence/gate-c/tools/rollback-gatec.sh`): frontend first, units, `runtime.json`, services link, restart | < 1 min |

After any rollback: `/health`, `version.json`, one example Run (§5).

## 4. Restart and incidents

| Symptom | Action |
|---|---|
| Session Host unhealthy | `sudo systemctl restart tbi-session-host` (ends live sessions: they are ephemeral; users press Run again) |
| Builds stuck | `/health` of the build service; `systemctl list-units 'tbi-build-job@*'`; `sudo systemctl restart tbi-build` (stops its predecessor's sandboxed steps, removes their jobs) |
| A QEMU left running | `sudo systemctl stop tbi-qemu@<id>` (never `pkill -f`) |
| Disk low | `df -h /`; the artifact store sweeps by retention; remove old `/srv/tbi-lab/dev-lab/<sha>` releases only if they are not the current or the rollback target |
| Gate down | `systemctl status caddy oauth2-proxy`; restart only with owner approval (they serve all routes) |
| Testers report "simulator busy" | Expected above capacity (policy `maxLiveSessions`); check `/health` sessions |

Sign-up shutdown (funnel counters on, `TBI_FUNNEL_COUNTERS=1`): on SIGTERM the intake closes, then flushes its
counters, under one 1.5 s deadline (a hanging close is given up after 1 s); the admin service flushes after its
drain (at most 5 s, unchanged) has finished or timed out, at most 1 s more. A busy counter lock is retried within
that bound and never removed unless stale; `funnel: flush gave up (lock_busy), N not written` means N counts were
lost. Only a busy lock logs that count: another failure logs at most a throttled `funnel: <operation> (<error class>)`
line without it, and a flush that hangs is abandoned at the deadline with no line. So the absence of the line does
not prove that nothing was lost. Counters off: shutdown is unchanged. Auto-approve after a lost state file: when there is evidence of an
earlier run (memory, `auto-approve.marker` or a marked request) it logs `auto-approve state missing, cut-off = now`;
a deleted state directory is not detected (limits: docs/alpha/SIGNUP-AUTO-APPROVE-RUNBOOK.md).

### Runtime unit layout, stop and removal failures

- **Layout.** The `tbi-qemu@` unit reads its one parameter from `<host state>/runtime-env/<id>.env`
  (`EnvironmentFile=`, no `-`: a missing file refuses the start) and discards stdout and stderr in the
  service manager; QEMU's stderr goes to `/session/runtime.stderr` through the unit's own shell redirect.
  The environment directory is the Session Host's (0700) and is never bound into the unit's view.
- **Host and unit ship together.** At boot the Session Host reads
  `systemctl show -p EnvironmentFiles -p StandardError tbi-qemu@check.service` and refuses with exit 78
  (no restart) when the installed unit does not use its environment directory with `StandardError=null`.
  A runtime unit without `TBI_HOST_STATE`, or an environment directory that is a link, not a directory or
  not owned by the host's user, is refused the same way. `switch-runtime.sh` changes only the runtime bind and
  refuses (`layout change: use install.sh`) when the template's `EnvironmentFile=` differs from the installed unit.
  If that `systemctl show` itself fails (cannot be started, times out or exits non-zero), nothing is known about the
  unit: the service exits 1 (`cannot read the installed runtime unit`) and `Restart=on-failure` retries.
- **Start-up stop.** Both services stop their predecessor's sandbox units first, under one deadline (30 s)
  for all of them. If the units cannot be listed, the service exits 1 and sweeps nothing; `Restart=on-failure`
  retries every 2 s. A list that keeps failing leaves the service down (fail closed) until systemctl works
  again; check `systemctl status` and the journal, fix systemctl/polkit, then `systemctl reset-failed` and
  start the service. Note: with `RestartSec=2` the default start limit may never trip, so a persistent failure
  shows as a restart loop, one refusal line per try.
- **Units that did not stop.** Logged as `{"event":"sandbox_stop_failed","site":"host.boot"|"builder.start","count":N}`
  (or `site:"host.session"` / `"builder.step"` for one unit at run time). Their session or job directory and
  environment file are kept; the next start stops the unit again and then removes them. Stop it explicitly:
  `sudo systemctl stop tbi-qemu@<id>` (never `pkill -f`), then restart the service in a quiet window.
- **Directories that cannot be removed.** Logged as
  `{"event":"sandbox_discard_failed","site":...,"count":N}` (count only). The rest is renamed to
  `.leftover-<random>` in the same directory, so the session or job name is free; each start retries
  leftovers. Leftovers use disk until removed: after the owning unit is inactive, an operator removes them as root
  (on Alpha only with owner approval). There is no automatic privileged cleaner.
- **Rollback.** Restore the previous release's units AND bundles together (never one without the other:
  old host + new unit, or the reverse, refuses or fails every session start), `daemon-reload`, restart the build
  service and the Session Host. Never alter backups. A left-over `runtime-env` directory is inert for the old
  release and may be removed afterwards. Rollback brings the previous unit layout back.
  Before starting an older release, remove any `.leftover-*` directories (see above, after their units are
  inactive): an older boot sweep does not handle a directory it cannot remove and may restart in a loop.
- **Alpha.** Only in the owner-approved release window, with no live sessions
  (`systemctl list-units 'tbi-qemu@*'` empty), units and bundles in one step.

## 5. Smoke after any change

The live acceptance script (Gate C), through a bounded relay to the gate:
```bash
NODE=$(command -v node); sudo -n timeout 1500 "$NODE" ~/tbi-s12-rel/relay.cjs 4656 /run/tbi-gate/internal.sock & r=$!
node .tmp/s12/live-s12.mjs http://127.0.0.1:4656/ <shots dir> <user prefix>
for c in $(pgrep -P $r); do sudo -n kill $c; done
```
(A copy of the script is kept in `docs/sprints/s12-evidence/gate-c/tools/live-s12.mjs`.)

## 6. Backup and restore

| Data | Where | Backup | Restore |
|---|---|---|---|
| Tester projects | the tester's browser (local-first) | **The user exports** (Projects → Export; the app menu → export the current project) `.tbilab` files | Import in any browser; verified end to end (`app/e2e/s13-export-real.spec.ts`) |
| Server state | `/etc/tbi` (keys, policy, `runtime.json`), units, polkit rule, release links | `/var/backups/tbi-lab/<name>-<UTC>/` before every change *(new: also nightly while the alpha runs, copied to the other VM)* | copy back and `daemon-reload` / restart (the rollback scripts) |

**Restoring from a backup.** Backups are root-only (0700). Expand file globs as root, e.g. `sudo sh -c "cp -p '$B'/bundles/* <target>/"`. A glob in the user's shell does not expand, and the copy silently misses files. That happened in the Sprint 13 staging rehearsal (B5 attempt 1). Then verify the restored state byte for byte against the backup (`cmp`) and check `/health`'s commit.
| Releases | `/srv/tbi-lab/services/<sha>`, `/srv/tbi-lab/dev-lab/<sha>`, `/srv/tbi-lab/release-artifacts/<lock id>` | immutable; kept | re-point links |
| Artifact store | `/var/lib/tbi-lab/artifacts` | rebuildable (builds are reproducible; reference images come from the release set) | `install.sh` imports the reference images; users rebuild |
| Runtime | `~/tbi-s12-rt-release/qemu-<id>`, `~/tbi-s8-rt/qemu-<id>` | never deleted while referenced | `switch-runtime.sh` |

**Restore rehearsal (H6 acceptance, staging):** back up `/etc/tbi-s8` and the units → delete the
copy's `runtime.json` and swap the policy → restore from the backup → `systemctl restart` → the
staging suites pass. **Rehearsed 2026-10-12:** restored in 1.9 s, all files byte-equal, 15/15 deployed checks pass ([record](../sprints/s13-evidence/h6/RESTORE-REHEARSAL.md)). Note: without `runtime.json` the build service starts with no capabilities (fail-closed: Wire refused), so always check the `runtime.json` id after a restore.
