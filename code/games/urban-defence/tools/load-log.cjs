// Machine-load sampler for the timing gate (user, 2026-12-01: a red taken while the user is using another
// heavy program is load-tainted, not a failure - it is rerun, and no limit changes).
//
// Run it beside a suite run:  node tools/load-log.cjs --out=<file.jsonl> [--every=5]
// It appends one JSON line per sample: time, total CPU %, and the heaviest other processes by CPU.
// Stop it with Ctrl+C or by killing the process.
//
// To judge a red: taintedWindows(logFile, startMs, endMs) says whether the run's window was loaded - a
// heavy program (HEAVY) running in any sample, or CPU above LOAD_LIMIT in at least LOADED_SHARE of them.
// The runner reruns a TIMING red from a loaded window once (run-pw-suites); a red from a quiet window,
// and any logic red, stands.
'use strict';
const fs = require('fs');
const { execFile } = require('child_process');

const LOAD_LIMIT = 40;                       // % total CPU above which a window counts as loaded
// The games and creative programs the user runs alongside the gate. Discord and Firefox run all the time
// and are left out (they would taint every window). The test browser (msedge) and the editor (Code) are not
// listed: the runs need them. Total CPU above LOAD_LIMIT taints a window on its own.
const HEAVY = /^(Deadlock|cs2|PathOfExileSteamClient|PathOfExile|PathOfExile2|ClipStudioPaint|CLIPStudioPaint)$/i;

// A share of a window's samples over LOAD_LIMIT that taints it: the desktop's own baseline spikes past
// 40% now and then (42% in a quiet rerun), and one spike tainting every long window would rerun them all.
const LOADED_SHARE = 0.2;

// (heavy programs are looked for BY NAME, not among the top processes by CPU: Get-Process's CPU is
// seconds since a process started, so a game launched ten minutes ago ranks far below Discord's days of
// uptime and was never seen)
function sample(callback) {
  const ps = [
    "$cpu=(Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter \"Name='_Total'\").PercentProcessorTime;",
    "$heavy=@(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '" + HEAVY.source + "' } | ForEach-Object { $_.Name } | Sort-Object -Unique);",
    "[pscustomobject]@{cpu=[int]$cpu; heavy=$heavy} | ConvertTo-Json -Compress -Depth 3",
  ].join(' ');
  execFile('powershell.exe', ['-NoProfile', '-Command', ps], { windowsHide: true }, (err, stdout) => {
    if (err) return callback(null);
    try { callback(JSON.parse(stdout.trim())); } catch (e) { callback(null); }
  });
}

function taintedWindows(logFile, startMs, endMs) {
  if (!fs.existsSync(logFile)) return { tainted: true, why: 'no load log for this window' };
  // (sample rows only - the runner's first line records the cores it pinned to)
  const rows = fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((r) => Number.isFinite(r.cpu));
  let inside = rows.filter((r) => r.t >= startMs && r.t <= endMs);
  // (a run shorter than one sample interval has no sample of its own: it is judged by the nearest
  // sample on each side, not tainted for want of one)
  if (!inside.length) {
    const before = rows.filter((r) => r.t < startMs).pop(), after = rows.find((r) => r.t > endMs);
    inside = [before, after].filter(Boolean);
  }
  if (!inside.length) return { tainted: true, why: 'no load samples near the window' };
  const heavy = [...new Set(inside.flatMap((r) => r.heavy || []))];
  const busy = inside.filter((r) => r.cpu > LOAD_LIMIT).length / inside.length;
  if (heavy.length) return { tainted: true, why: `${heavy.join(', ')} running` };
  if (busy >= LOADED_SHARE) return { tainted: true, why: `CPU over ${LOAD_LIMIT}% in ${Math.round(busy * 100)}% of the window's samples` };
  return { tainted: false, why: `quiet (CPU over ${LOAD_LIMIT}% in ${Math.round(busy * 100)}% of samples)` };
}

function main() {
  const out = (process.argv.find((a) => a.startsWith('--out=')) || '').slice(6);
  const every = Number((process.argv.find((a) => a.startsWith('--every=')) || '--every=5').slice(8)) * 1000;
  if (!out) { console.error('usage: node tools/load-log.cjs --out=<file.jsonl> [--every=5]'); process.exit(2); }
  const tick = () => sample((s) => {
    if (!s) return;
    const row = { t: Date.now(), cpu: s.cpu, heavy: [].concat(s.heavy || []) };
    fs.appendFileSync(out, JSON.stringify(row) + '\n');
  });
  tick();
  setInterval(tick, every);
}

if (require.main === module) main();
module.exports = { taintedWindows, LOAD_LIMIT, LOADED_SHARE, HEAVY };
