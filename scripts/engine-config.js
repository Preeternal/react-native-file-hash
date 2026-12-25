const fs = require('node:fs');
const path = require('node:path');

const packageRoot = path.resolve(__dirname, '..');
const library = require(path.join(packageRoot, 'package.json'));
const configKey = 'reactNativeFileHash';
const validEngines = new Set(['native', 'zig']);
const validPlatforms = new Set(['android', 'ios']);

function isObject(value) {
    return value != null && typeof value === 'object' && !Array.isArray(value);
}

function findAppPackage(start) {
    let directory = path.resolve(start);

    while (true) {
        const filename = path.join(directory, 'package.json');
        if (fs.existsSync(filename)) {
            const manifest = JSON.parse(fs.readFileSync(filename, 'utf8'));
            if (manifest.name !== library.name) {
                return { filename, manifest };
            }
        }

        const parent = path.dirname(directory);
        if (parent === directory) {
            return null;
        }
        directory = parent;
    }
}

function normalizeEngine(value, source) {
    if (typeof value !== 'string') {
        throw new Error(
            `${source} must be 'native' or 'zig' (got ${JSON.stringify(value)})`
        );
    }

    const engine = value.trim().toLowerCase();
    if (!validEngines.has(engine)) {
        throw new Error(`${source} must be 'native' or 'zig' (got '${value}')`);
    }
    return engine;
}

function resolveAppRoot(appRoot) {
    return (
        appRoot ||
        process.env.INIT_CWD ||
        process.env.npm_config_local_prefix ||
        process.cwd()
    );
}

function readPackageConfig(appRoot) {
    const app = findAppPackage(resolveAppRoot(appRoot));
    const config = app?.manifest?.[configKey];
    const result = {
        appPackagePath: app?.filename ?? null,
        globalEngine: null,
        platformEngines: {},
    };

    if (config == null) {
        return result;
    }
    if (!isObject(config)) {
        throw new Error(
            `${configKey} must be an object in the app package.json.`
        );
    }

    if (Object.prototype.hasOwnProperty.call(config, 'engine')) {
        result.globalEngine = normalizeEngine(
            config.engine,
            `${configKey}.engine`
        );
    }

    if (config.platforms == null) {
        return result;
    }
    if (!isObject(config.platforms)) {
        throw new Error(
            `${configKey}.platforms must be an object in the app package.json.`
        );
    }

    for (const [platform, platformConfig] of Object.entries(config.platforms)) {
        if (!validPlatforms.has(platform)) {
            throw new Error(
                `${configKey}.platforms.${platform} is not supported; expected 'android' or 'ios'.`
            );
        }
        if (!isObject(platformConfig)) {
            throw new Error(
                `${configKey}.platforms.${platform} must be an object.`
            );
        }
        if (Object.prototype.hasOwnProperty.call(platformConfig, 'engine')) {
            result.platformEngines[platform] = normalizeEngine(
                platformConfig.engine,
                `${configKey}.platforms.${platform}.engine`
            );
        }
    }

    return result;
}

function resolvePackageEngine(appRoot, platform) {
    if (!validPlatforms.has(platform)) {
        throw new Error(
            `Unknown platform '${platform}'; expected 'android' or 'ios'.`
        );
    }

    const config = readPackageConfig(appRoot);
    if (config.platformEngines[platform] != null) {
        return {
            engine: config.platformEngines[platform],
            configured: true,
            source: `${configKey}.platforms.${platform}.engine`,
            appPackagePath: config.appPackagePath,
        };
    }
    if (config.globalEngine != null) {
        return {
            engine: config.globalEngine,
            configured: true,
            source: `${configKey}.engine`,
            appPackagePath: config.appPackagePath,
        };
    }
    return {
        engine: 'native',
        configured: false,
        source: 'default',
        appPackagePath: config.appPackagePath,
    };
}

function parseArguments(args) {
    const options = {};
    for (let index = 0; index < args.length; index += 1) {
        const arg = args[index];
        if (arg === '--app-root' && args[index + 1]) {
            options.appRoot = args[++index];
        } else if (arg === '--platform' && args[index + 1]) {
            options.platform = args[++index];
        } else {
            throw new Error(`Unknown argument: ${arg}`);
        }
    }
    return options;
}

module.exports = {
    findAppPackage,
    normalizeEngine,
    readPackageConfig,
    resolveAppRoot,
    resolvePackageEngine,
    validEngines,
    validPlatforms,
};

if (require.main === module) {
    try {
        const options = parseArguments(process.argv.slice(2));
        process.stdout.write(
            `${JSON.stringify(
                resolvePackageEngine(options.appRoot, options.platform || 'ios')
            )}\n`
        );
    } catch (error) {
        process.stderr.write(`${error.message}\n`);
        process.exitCode = 1;
    }
}
