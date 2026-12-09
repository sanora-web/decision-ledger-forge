// Offline manifest check using the validator bundled with the Forge CLI (forge lint needs a login).
const path = require('path');
const os = require('os');
const m = require(path.join(os.homedir(), '.npm-global/lib/node_modules/@forge/cli/node_modules/@forge/manifest'));
m.validate(false, path.join(__dirname, '..', 'manifest.yml')).then((r) => {
  console.log('success:', r.success);
  for (const e of r.errors || []) console.log('-', e.level || '', e.message, e.reference ? `(${e.reference})` : '', e.line ? `line ${e.line}` : '');
  process.exit(r.success ? 0 : 1);
});
