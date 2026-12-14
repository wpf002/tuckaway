import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'town.tuckaway.app',
  appName: 'Tuckaway Town',
  webDir: 'dist',
  ios: {
    contentInset: 'never',
    backgroundColor: '#fff6e4',
    scrollEnabled: false,
  },
};

export default config;
