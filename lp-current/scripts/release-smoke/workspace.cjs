// Only serve local, assembled files. All identity and business responses are fixtures.
const fs = require("node:fs"),
  path = require("node:path");
const root = path.resolve(__dirname, "../..");
const { release, files } = require("../../release/manifest.json");
const dist = path.join(root, "output", release);
const sha = (file) => require("node:crypto").createHash("sha256").update(fs.readFileSync(file)).digest("hex");
for (const [asset, hash] of Object.entries(files)) {
  if (sha(path.join(dist, asset)) !== hash) throw Error("Reassemble the release before testing: " + asset);
}
const output = fs.mkdtempSync(path.join(root, "output", "browser-"));
console.log("Release", release, output);
module.exports = { dist, output };
