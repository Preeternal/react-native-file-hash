const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const scripts = path.resolve(__dirname, '..');

function fixture(t) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'filehash-ci-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const bin = path.join(root, 'bin');
    const app = path.join(root, 'FileHashRN089');
    fs.mkdirSync(bin);
    fs.mkdirSync(path.join(app, 'ios'), { recursive: true });
    fs.mkdirSync(path.join(app, 'android'), { recursive: true });
    function mock(name, body) {
        fs.writeFileSync(path.join(bin, name), `#!/bin/bash\n${body}\n`, {
            mode: 0o755,
        });
    }
    const env = {
        ...process.env,
        PATH: `${bin}:${process.env.PATH}`,
        RN_WORK_DIR: root,
        MOCK_ROOT: root,
    };
    return { root, app, mock, env };
}

test('iOS: a failed pod install fails the job but remaining combinations run', (t) => {
    const f = fixture(t);
    f.mock(
        'bundle',
        'if [[ "$*" == *"pod install"* && "$ZFH_ENGINE" == native ]]; then exit 1; fi'
    );
    f.mock('npx', 'exit 0');
    f.mock('plutil', 'exit 0');
    f.mock('xcodebuild', 'echo "$*" >> "$MOCK_ROOT/builds"');
    const result = spawnSync('bash', [path.join(scripts, 'ci-rn089-ios.sh')], {
        env: f.env,
        encoding: 'utf8',
    });
    assert.equal(result.status, 1, result.stdout + result.stderr);
    const builds = fs.readFileSync(path.join(f.root, 'builds'), 'utf8');
    assert.equal(builds.trim().split('\n').length, 3);
    assert.doesNotMatch(builds, /derived-pods-native/);
    assert.match(builds, /derived-pods-zig/);
    assert.match(builds, /derived-spm-native/);
    assert.match(builds, /derived-spm-zig/);
});

for (const outcome of ['PASS', 'FAIL']) {
    test(`Android: native ${outcome} determines the smoke result`, (t) => {
        const f = fixture(t);
        f.mock(
            'npx',
            'echo \'{"project":{"android":{"packageName":"com.fixture"}}}\''
        );
        fs.writeFileSync(
            path.join(f.app, 'android', 'gradlew'),
            '#!/bin/sh\nexit 0\n',
            { mode: 0o755 }
        );
        f.mock(
            'adb',
            `if [[ "$1" == exec-out ]]; then echo 'FILE_HASH_SMOKE=${outcome}'; fi`
        );
        const result = spawnSync(
            'bash',
            [path.join(scripts, 'ci-rn089-android-smoke.sh')],
            {
                env: f.env,
                encoding: 'utf8',
            }
        );
        assert.equal(
            result.status,
            outcome === 'PASS' ? 0 : 1,
            result.stdout + result.stderr
        );
    });
}
