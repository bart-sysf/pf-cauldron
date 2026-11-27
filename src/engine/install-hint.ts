export type InstallMode = 'prompt' | 'ios';

export interface InstallContext {
  standalone: boolean;
  coarse: boolean;
  dismissed: boolean;
  hasPrompt: boolean;
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
}

/** How to offer installing the app, or null when no hint should show. */
export function installMode(context: InstallContext): InstallMode | null {
  if (context.standalone || !context.coarse || context.dismissed) return null;
  if (context.hasPrompt) return 'prompt';
  const ios = /iPad|iPhone|iPod/.test(context.userAgent) || (context.platform === 'MacIntel' && context.maxTouchPoints > 1);
  return ios ? 'ios' : null;
}
