"""Sign a staging APK using the existing test certificate. Never log signing data."""
import base64
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile
import zipfile

package = 'taxi.yamu.rider.staging'
certificate = '6ce859b8b8e71925a1ba870c0f6681b06e78187c006e7e65bdaafe228bd829ce'
tools = Path(os.environ['ANDROID_HOME']) / 'build-tools/36.0.0'
unsigned = Path('android/app/build/outputs/apk/release/app-release-unsigned.apk')
output = Path('dist/staging')
output.mkdir(parents=True, exist_ok=False)
apk = output / 'Yamu-rider-staging.apk'
encoded = os.environ.pop('YAMU_STAGING_SIGNING', '')
if not encoded:
    raise SystemExit('Missing staging signing secret')
config = json.loads(base64.b64decode(encoded, validate=True))
with tempfile.TemporaryDirectory(dir=os.environ['RUNNER_TEMP']) as tmp:
    key = Path(tmp) / 'staging.jks'
    key.write_bytes(base64.b64decode(config['keystore'], validate=True))
    key.chmod(0o600)
    signing = subprocess.run([
        tools / 'apksigner', 'sign', '--ks', key, '--ks-key-alias', config['keyAlias'],
        '--ks-pass', 'env:STORE_PASS', '--key-pass', 'env:KEY_PASS',
        '--v4-signing-enabled', 'false', '--out', apk, unsigned,
    ], env={**os.environ, 'STORE_PASS': config['keystorePassword'], 'KEY_PASS': config['keyPassword']},
        capture_output=True)
    if signing.returncode:
        raise SystemExit('APK signing failed')
verified = subprocess.check_output([tools / 'apksigner','verify','--print-certs',apk],text=True)
if 'Signer #1 certificate SHA-256 digest: ' + certificate not in verified:
    raise SystemExit('Unexpected signing identity')
info = subprocess.check_output([tools / 'aapt','dump','badging',apk],text=True)
version = int(os.environ['APK_VERSION']) + 1
if f"package: name='{package}' versionCode='{version}'" not in info or 'application-debuggable' in info:
    raise SystemExit('Wrong package, version or build type')
with zipfile.ZipFile(apk) as archive:
    bundle = archive.read('assets/index.android.bundle')
    if any(value not in bundle for value in (b'https://api-staging.yamu.taxi',
            b'onbmbkmoukooltyaiarv.supabase.co', b'x-vercel-trusted-oidc-idp-token')) or b'https://api.yamu.taxi' in bundle:
        raise SystemExit('Unexpected API configuration')
digest = hashlib.sha256(apk.read_bytes()).hexdigest()
apk.with_suffix('.apk.sha256').write_text(f'{digest}  {apk.name}\n')
print(package, version, digest)
