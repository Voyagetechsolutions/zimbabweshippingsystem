const { getDefaultConfig } = require('expo/metro-config');
const path = require('node:path');

const config = getDefaultConfig(__dirname);
const sharedUtils = path.resolve(__dirname, '../src/utils');
config.watchFolders = [...(config.watchFolders || []), sharedUtils];

// Shared workspace hooks must load the staff app's React instance, including
// on EAS where dependencies are installed only inside staff-app.
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const fromSharedUtils = context.originModulePath.startsWith(sharedUtils + path.sep);
  const isReact = moduleName === 'react' || moduleName.startsWith('react/') || moduleName === 'react-native';
  const request = fromSharedUtils && isReact
    ? path.join(__dirname, 'node_modules', moduleName)
    : moduleName;
  return context.resolveRequest(context, request, platform);
};

module.exports = config;
