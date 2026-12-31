const fs = require('node:fs');
const assert = require('node:assert/strict');
const profile = require('../eas.json').build.staging.env;
for (const [key,value] of Object.entries(profile)) assert.equal(process.env[key],value,key);
const apk = require('../app.config.js').android.package;
assert.equal(apk, 'taxi.yamu.rider.staging');
const version = Number(process.env.APK_VERSION) + 1;
assert(Number.isSafeInteger(version) && version >= 2 && version <= 2100000000);
const path = 'android/app/build.gradle';
const source = fs.readFileSync(path,'utf8');
assert(source.includes("applicationId '" + apk + "'"));
const updated = source.replace(/versionCode 1\b/, 'versionCode ' + version)
  .replace(/(\brelease\s*\{\s*(?:\/\/[^\n]*\s*)*)signingConfig signingConfigs\.debug/, '$1signingConfig null');
assert(updated.includes('versionCode ' + version) && updated.includes('signingConfig null'));
fs.writeFileSync(path, updated);
const wrapper = 'android/gradle/wrapper/gradle-wrapper.properties';
const props = fs.readFileSync(wrapper,'utf8');
assert(props.includes('/gradle-9.3.1-bin.zip'));
fs.writeFileSync(wrapper,props.replace('networkTimeout=10000','networkTimeout=90000')+
  '\ndistributionSha256Sum=b266d5ff6b90eada6dc3b20cb090e3731302e553a27c5d3e4df1f0d76beaff06\n');

const manifest = fs.readFileSync('android/app/src/main/AndroidManifest.xml','utf8');
assert(/<application\b[^>]*android:allowBackup="false"/.test(manifest),'Disable Android backup before signing');
assert(!/android:(usesCleartextTraffic|debuggable)="true"/.test(manifest),'Unexpected debug or cleartext setting');
