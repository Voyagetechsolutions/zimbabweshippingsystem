const { createRunOncePlugin } = require('expo/config-plugins');

// Expo applies the notifications plugin automatically when the package is
// installed. Mark it handled in builds that do not have push credentials.
module.exports = createRunOncePlugin(config => config, 'expo-notifications');
