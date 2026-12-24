const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Drizzle migrations are shipped as .sql files, so Metro has to resolve them.
config.resolver.sourceExts.push('sql');
// The hadith books ship as a prebuilt SQLite file.
config.resolver.assetExts.push('db');

module.exports = config;
