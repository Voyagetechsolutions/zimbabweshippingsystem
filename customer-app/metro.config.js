const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');
const config = getDefaultConfig(__dirname);
// Pure booking rules are shared with the website; watch them for native builds.
config.watchFolders = [...(config.watchFolders || []), path.resolve(__dirname, '../src/utils')];
module.exports = config;
