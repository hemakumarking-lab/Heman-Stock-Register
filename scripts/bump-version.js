const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const verFile = path.join(root, "version.json");
const now = new Date();
const pad = (n) => String(n).padStart(2, "0");
const stamp = `${now.getUTCFullYear()}.${pad(now.getUTCMonth() + 1)}.${pad(now.getUTCDate())}.${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}`;
const runNum = process.env.GITHUB_RUN_NUMBER ? `.r${process.env.GITHUB_RUN_NUMBER}` : "";
const version = `1.0.${stamp}${runNum}`;
const buildNumber = process.env.GITHUB_RUN_NUMBER || stamp;

fs.writeFileSync(verFile, JSON.stringify({ appName: "HSR", version, buildNumber }, null, 2) + "\n");

for (const rel of ["index.html", "www/index.html"]) {
  const full = path.join(root, rel);
  if (fs.existsSync(full)) {
    let html = fs.readFileSync(full, "utf8");
    html = html.replace(/version:\s*"[^"]*"/, `version: "${version}"`);
    html = html.replace(/buildNumber:\s*"[^"]*"/, `buildNumber: "${buildNumber}"`);
    html = html.replace(/(<div class="about-kv-val" id="about-app-version">)[^<]*(<\/div>)/, `$1${version}$2`);
    html = html.replace(/(<div class="about-kv-val" id="about-build-number">)[^<]*(<\/div>)/, `$1${buildNumber}$2`);
    html = html.replace(/(Stock IN \/ OUT Register • v)[^<]*(<\/div>)/, `$1${version}$2`);
    fs.writeFileSync(full, html, "utf8");
  }
}

const gradleFile = path.join(root, "android/app/build.gradle");
if (fs.existsSync(gradleFile)) {
  let gradle = fs.readFileSync(gradleFile, "utf8");
  const vCode = parseInt(process.env.GITHUB_RUN_NUMBER || "1", 10) || 1;
  gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${vCode}`);
  gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${version}"`);
  fs.writeFileSync(gradleFile, gradle, "utf8");
}

console.log(`Updated HSR build version to ${version} (build ${buildNumber})`);
