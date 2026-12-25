const pkg = require('./package.json');
let configPlugins;
try {
    configPlugins = require('@expo/config-plugins');
} catch (error) {
    const errorCode = error && error.code;
    if (errorCode !== 'MODULE_NOT_FOUND') {
        throw error;
    }
    configPlugins = require('expo/config-plugins');
}
const { createRunOncePlugin, withInfoPlist, withPodfile } = configPlugins;
const { resolvePackageEngine } = require('./scripts/engine-config');
const withAndroidGradleProperties =
    typeof configPlugins.withAndroidGradleProperties === 'function'
        ? configPlugins.withAndroidGradleProperties
        : configPlugins.withGradleProperties;

if (typeof withAndroidGradleProperties !== 'function') {
    throw new Error(
        `${pkg.name}: incompatible expo config-plugins API (missing Gradle properties helper).`
    );
}

const PLUGIN_NAME = pkg.name;
const VALID_ENGINES = new Set(['native', 'zig']);
const PODFILE_BLOCK_START = '# @preeternal/react-native-file-hash begin';
const PODFILE_BLOCK_END = '# @preeternal/react-native-file-hash end';

function normalizeEngine(rawEngine) {
    const normalized =
        rawEngine == null ? '' : String(rawEngine).trim().toLowerCase();
    const engine = normalized === '' ? 'native' : normalized;
    if (!VALID_ENGINES.has(engine)) {
        throw new Error(
            `${PLUGIN_NAME}: invalid engine '${rawEngine}'. Expected 'native' or 'zig'.`
        );
    }
    return engine;
}

function setAndroidEngine(config, engine) {
    return withAndroidGradleProperties(config, (mod) => {
        const key = 'react_native_file_hash_engine';
        const existing = mod.modResults.find(
            (item) => item.type === 'property' && item.key === key
        );

        if (existing) {
            existing.value = engine;
        } else {
            mod.modResults.push({
                type: 'property',
                key,
                value: engine,
            });
        }

        return mod;
    });
}

function updatePodfileContents(contents, engine) {
    const managedBlock =
        `${PODFILE_BLOCK_START}\n` +
        `ENV['ZFH_ENGINE'] ||= '${engine}'\n` +
        `${PODFILE_BLOCK_END}`;

    const escapedStart = PODFILE_BLOCK_START.replace(
        /[.*+?^${}()|[\]\\]/g,
        '\\$&'
    );
    const escapedEnd = PODFILE_BLOCK_END.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const managedBlockRegex = new RegExp(
        `${escapedStart}[\\s\\S]*?${escapedEnd}`,
        'm'
    );

    if (managedBlockRegex.test(contents)) {
        return contents.replace(managedBlockRegex, managedBlock);
    }

    const existingEnvRegex =
        /ENV\[['"]ZFH_ENGINE['"]\]\s*(?:\|\|)?=\s*['"][^'"]*['"]/;
    if (existingEnvRegex.test(contents)) {
        return contents.replace(
            existingEnvRegex,
            `ENV['ZFH_ENGINE'] ||= '${engine}'`
        );
    }

    const firstNonCommentLineRegex = /^((?:\s*#.*\n)*)/;
    const match = contents.match(firstNonCommentLineRegex);
    const insertAt = match ? match[0].length : 0;
    return (
        contents.slice(0, insertAt) +
        `${managedBlock}\n\n` +
        contents.slice(insertAt)
    );
}

function setIosEngine(config, engine) {
    config = withInfoPlist(config, (mod) => {
        // Expo Prebuild currently uses CocoaPods on iOS. Keep this value in
        // sync for React Native's SwiftPM selector; it does not enable SwiftPM.
        mod.modResults.ZFHEngine = engine;
        return mod;
    });

    return withPodfile(config, (mod) => {
        mod.modResults.contents = updatePodfileContents(
            mod.modResults.contents,
            engine
        );
        return mod;
    });
}

function selectEngine(appRoot, platform, props) {
    const packageSelection = resolvePackageEngine(appRoot, platform);
    if (!Object.prototype.hasOwnProperty.call(props, 'engine')) {
        return packageSelection.engine;
    }

    const legacyEngine = normalizeEngine(props.engine);
    if (
        packageSelection.configured &&
        packageSelection.engine !== legacyEngine
    ) {
        console.warn(
            `${PLUGIN_NAME}: ${packageSelection.source} ` +
                `'${packageSelection.engine}' overrides Expo plugin engine ` +
                `'${legacyEngine}' for ${platform}.`
        );
    }
    return packageSelection.configured ? packageSelection.engine : legacyEngine;
}

function withFileHashEngine(config, props = {}) {
    const appRoot = config._internal?.projectRoot || process.cwd();
    const androidEngine = selectEngine(appRoot, 'android', props);
    const iosEngine = selectEngine(appRoot, 'ios', props);
    config = setAndroidEngine(config, androidEngine);
    config = setIosEngine(config, iosEngine);
    return config;
}

module.exports = createRunOncePlugin(withFileHashEngine, pkg.name, pkg.version);
