const fs = require('node:fs');
const path = require('node:path');

module.exports = ({ config }) => {
  const localFile = path.join(__dirname, 'google-services.json');
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON || (fs.existsSync(localFile) ? './google-services.json' : undefined);
  const phonePush = {
    android: Boolean(googleServicesFile),
    ios: process.env.ENABLE_CUSTOMER_IOS_PUSH === 'true',
  };
  return {
    ...config,
    android: {
      ...config.android,
      ...(googleServicesFile ? { googleServicesFile } : {}),
    },
    plugins: [
      ...config.plugins,
      ...(phonePush.android || phonePush.ios ? [['expo-notifications', { defaultChannel: 'customer-updates' }]] : []),
    ],
    extra: { ...config.extra, phonePush },
  };
};
