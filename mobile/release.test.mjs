import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const staging=require('./eas.json').build.staging.env;
function check(env){
  return spawnSync(process.execPath,['-e',`const config=require('./app.config.js');
    require('node:assert/strict').equal(config.android.allowBackup,false);
    console.log(config.android.package)`],{env,encoding:'utf8'});
}
test('staging is isolated from other API origins and disables Android backup',()=>{
 const result=check(staging);
 assert.equal(result.status,0);
 assert.match(result.stdout.trim(),/^taxi\.yamu\.(rider|driver)\.staging$/);
 for(const api of ['http://127.0.0.1:3000','https://api.yamu.taxi','https://example.com']){
   assert.match(check({...staging,EXPO_PUBLIC_API_URL:api}).stderr,/variant and API URL must match/);
 }
});

test('release profiles require a secure, environment-specific Auth origin', () => {
  const production = require('./eas.json').build.production.env;
  for (const profile of [staging, production]) {
    for (const auth of ['', 'http://example.com', 'https://user@example.com', 'https://example.com/path']) {
      assert.match(check({...profile, EXPO_PUBLIC_SUPABASE_URL: auth}).stderr, /Auth URL/);
    }
  }
  const other = 'https://example.com';
  assert.match(check({...staging, EXPO_PUBLIC_SUPABASE_URL: other}).stderr, /Auth URL/);
  assert.match(check({...production, EXPO_PUBLIC_SUPABASE_URL: staging.EXPO_PUBLIC_SUPABASE_URL}).stderr, /Auth URL/);
  assert.equal(check({...production, EXPO_PUBLIC_SUPABASE_URL: other}).status, 0);
});
