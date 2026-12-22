// The browser-check tool leaves no profile behind: runs check-beta-game twice on a one-line scenario and counts the Edge
// profiles in the temp folder before and after (WGM, the Checklist's 12-22 ask). Exit 1 if a run left its profile.
//   node tools/check-beta-profiles.cjs
const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const PREFIX = 'urban-beta-edge-';
const list = () => new Set(fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith(PREFIX)));
const scenario = path.join(os.tmpdir(), `beta-profile-check-${process.pid}.js`);
fs.writeFileSync(scenario, "return { checks: ['PASS the page came up'] };\n");
const before = list();
let ok = true;
for (let k = 0; k < 2; k += 1) {
  let out = '';
  try {
    out = execFileSync(process.execPath, [path.join(__dirname, 'check-beta-game.cjs'), '--page=pixel-world.html', '--params=det=1', `--scenario=${scenario}`, '--timeout=120000', '--wait=300'],
      { cwd: path.join(__dirname, '..'), env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (error) { out = String(error.stdout || ''); }
  const removed = /"profileRemoved": true/.test(out);
  console.log(`run ${k + 1}: ${/RESULT: PASS/.test(out) ? 'page up' : 'page FAILED'}, profile removed ${removed}`);
  if (!removed) ok = false;
}
const left = [...list()].filter((n) => !before.has(n));
fs.rmSync(scenario, { force: true });
console.log(`${ok && left.length === 0 ? 'PASS' : 'FAIL'} no Edge profile left behind (${left.length} new: ${left.join(', ') || 'none'})`);
process.exitCode = ok && left.length === 0 ? 0 : 1;
