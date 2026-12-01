// Machine-load sampler for the timing gate (user, 2026-12-01: a red taken while the user is using another
// heavy program is load-tainted, not a failure - it is rerun, and no limit changes).
//
// Run it beside a suite run:  node tools/load-log.cjs --out=<file.jsonl> [--every=5]
// It appends one JSON line per sample: time, total CPU %, and the heaviest other processes by CPU.
// Stop it with Ctrl+C or by killing the process.
//
// To judge a red: taintedWindows(logFile, startMs, endMs) returns the samples inside the run's window
// where CPU was above LOAD_LIMIT or a heavy program (HEAVY) was running. A failing check whose window
// overlaps any such sample is marked load-tainted and rerun; a red outside any such window stands.
'use strict';
const fs = require('fs');
const { execFile } = require('child_process');

const LOAD_LIMIT = 40;                       // % total CPU above which a window counts as loaded
// The games and creative programs the user runs alongside the gate. Discord and Firefox run all the time
// and are left out (they would taint every window). The test browser (msedge) and the editor (Code) are not
// listed: the runs need them. Total CPU above LOAD_LIMIT taints a window on its own.
const HEAVY = /^(Deadlock|cs2|PathOfExileSteamClient|PathOfExile|PathOfExile2|ClipStudioPaint|CLIPStudioPaint)$/i;

function sample(callback) {
  const ps = [
    "$cpu=(Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter \"Name='_Total'\").PercentProcessorTime;",
    "$top=Get-Process | Sort-Object CPU -Descending | Select-Object -First 8 Name,Id,@{n='cpu';e={[math]::Round($_.CPU,1)}};",
    "[pscustomobject]@{cpu=[int]$cpu; top=@($top|ForEach-Object{[pscustomobject]@{name=$_.Name;id=$_.Id;cpu=$_.cpu}})} | ConvertTo-Json -Compress -Depth 3",
  ].join(' ');
  execFile('powershell.exe', ['-NoProfile', '-Command', ps], { windowsHide: true }, (err, stdout) => {
    if (err) return callback(null);
    try { callback(JSON.parse(stdout.trim())); } catch (e) { callback(null); }
  });
}

function heavyOf(top) {
  return (top || []).filter((p) => HEAVY.test(p.name) && p.name !== 'node' && p.name !== 'powershell').map((p) => p.name);
}

function taintedWindows(logFile, startMs, endMs) {
  if (!fs.existsSync(logFile)) return { tainted: true, why: 'no load log for this window' };
  const rows = fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const inside = rows.filter((r) => r.t >= startMs && r.t <= endMs);
  if (!inside.length) return { tainted: true, why: 'no load samples inside the window' };
  const loaded = inside.filter((r) => r.cpu > LOAD_LIMIT || r.heavy.length);
  return loaded.length
    ? { tainted: true, why: `load ${Math.max(...loaded.map((r) => r.cpu))}% with ${[...new Set(loaded.flatMap((r) => r.heavy))].join(', ') || 'CPU load'}` }
    : { tainted: false, why: 'quiet throughout' };
}

function main() {
  const out = (process.argv.find((a) => a.startsWith('--out=')) || '').slice(6);
  const every = Number((process.argv.find((a) => a.startsWith('--every=')) || '--every=5').slice(8)) * 1000;
  if (!out) { console.error('usage: node tools/load-log.cjs --out=<file.jsonl> [--every=5]'); process.exit(2); }
  const tick = () => sample((s) => {
    if (!s) return;
    const row = { t: Date.now(), cpu: s.cpu, heavy: heavyOf(s.top), top: (s.top || []).slice(0, 4).map((p) => p.name) };
    fs.appendFileSync(out, JSON.stringify(row) + '\n');
  });
  tick();
  setInterval(tick, every);
}

if (require.main === module) main();
module.exports = { taintedWindows, LOAD_LIMIT, HEAVY };
