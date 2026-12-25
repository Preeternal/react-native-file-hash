const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const { readPackageConfig, resolvePackageEngine } = require('../engine-config');
const generateSpm = require('../spm-autolinking-plugin');

function fixture(t, config) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'filehash-engine-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    fs.mkdirSync(path.join(root, 'app', 'android'), { recursive: true });
    fs.writeFileSync(
        path.join(root, 'app', 'package.json'),
        JSON.stringify(
            {
                name: 'engine-config-fixture',
                ...(config == null ? {} : { reactNativeFileHash: config }),
            },
            null,
            2
        ) + '\n'
    );
    return path.join(root, 'app');
}

test('defaults to native when the app has no engine configuration', (t) => {
    const appRoot = fixture(t);
    assert.deepEqual(resolvePackageEngine(appRoot, 'android'), {
        engine: 'native',
        configured: false,
        source: 'default',
        appPackagePath: path.join(appRoot, 'package.json'),
    });
});

test('uses the global engine and platform objects override it', (t) => {
    const appRoot = fixture(t, {
        engine: 'zig',
        platforms: {
            ios: { engine: 'native' },
        },
    });

    assert.equal(resolvePackageEngine(appRoot, 'android').engine, 'zig');
    assert.deepEqual(resolvePackageEngine(appRoot, 'ios'), {
        engine: 'native',
        configured: true,
        source: 'reactNativeFileHash.platforms.ios.engine',
        appPackagePath: path.join(appRoot, 'package.json'),
    });
});

test('finds the app package from a nested Android directory', (t) => {
    const appRoot = fixture(t, {
        platforms: {
            android: { engine: 'zig' },
        },
    });

    assert.equal(
        resolvePackageEngine(path.join(appRoot, 'android'), 'android').engine,
        'zig'
    );
});

test('requires platform values to be objects', (t) => {
    const appRoot = fixture(t, {
        platforms: {
            ios: 'zig',
        },
    });

    assert.throws(
        () => readPackageConfig(appRoot),
        /reactNativeFileHash\.platforms\.ios must be an object/
    );
});

test('rejects unsupported engine values', (t) => {
    const appRoot = fixture(t, { engine: 'fast' });

    assert.throws(
        () => resolvePackageEngine(appRoot, 'ios'),
        /reactNativeFileHash\.engine must be 'native' or 'zig'/
    );
});

function generatePackage(appRoot) {
    const result = generateSpm({
        appRoot,
        outputDir: path.join(appRoot, 'out'),
    });
    const manifest = fs.readFileSync(
        path.join(result.packageDependencies[0].path, 'Package.swift'),
        'utf8'
    );
    return { manifest, watchPaths: result.watchPaths };
}

test('SwiftPM refreshes the selected core and watches the app manifest', (t) => {
    const appRoot = fixture(t);
    const filename = path.join(appRoot, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(filename, 'utf8'));
    for (const engine of ['native', 'zig', 'native']) {
        pkg.reactNativeFileHash = { platforms: { ios: { engine } } };
        fs.writeFileSync(filename, JSON.stringify(pkg));
        const { manifest, watchPaths } = generatePackage(appRoot);
        assert.ok(watchPaths.includes(filename));
        assert.ok(watchPaths.includes(require.resolve('../engine-config')));
        assert.equal(
            manifest.includes('ZigFilesHash.xcframework'),
            engine === 'zig'
        );
        assert.equal(
            manifest.includes('FileHashBridgeZig.mm'),
            engine === 'zig'
        );
        assert.equal(
            manifest.includes('FileHashNativeCore'),
            engine === 'native'
        );
        assert.equal(
            manifest.includes('FileHashBridgeNative.m'),
            engine === 'native'
        );
    }
});

test('SwiftPM warns when Info.plist overrides package.json', (t) => {
    const appRoot = fixture(t, { engine: 'zig' });
    const plist = path.join(appRoot, 'ios', 'Info.plist');
    fs.mkdirSync(path.dirname(plist));
    fs.writeFileSync(plist, '<key>ZFHEngine</key><string>native</string>');
    const warn = t.mock.method(console, 'warn', () => {});
    const { manifest, watchPaths } = generatePackage(appRoot);
    assert.ok(watchPaths.includes(plist));
    assert.match(manifest, /FileHashNativeCore/);
    assert.doesNotMatch(manifest, /ZigFilesHash/);
    assert.equal(warn.mock.callCount(), 1);
    assert.match(
        warn.mock.calls[0].arguments[0],
        /ZFHEngine 'native'.*reactNativeFileHash.engine 'zig'/
    );
});
