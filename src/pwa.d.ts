declare module 'virtual:pwa-register' {
  export interface RegisterSWOptions { immediate?: boolean; onNeedRefresh?: () => void; onOfflineReady?: () => void; onRegisterError?: (error: unknown) => void }
  export function registerSW(options?: RegisterSWOptions): () => Promise<void>;
}
declare const __APP_VERSION__: string;
