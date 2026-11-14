export function canRenderNativeMap(platform: string, androidConfigured: unknown, expoGo: boolean): boolean {
  return platform !== 'android' || expoGo || androidConfigured === true;
}
