const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');
const config = getDefaultConfig(__dirname);
// Collection comparisons are shared with the admin website.
config.watchFolders = [...(config.watchFolders || []), path.resolve(__dirname, '../src/utils')];
module.exports = config;
