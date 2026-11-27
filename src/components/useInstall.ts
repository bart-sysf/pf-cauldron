import { ref } from 'vue';

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** The captured `beforeinstallprompt` event (Chromium only). */
export const installPrompt = ref<InstallPromptEvent>();

export function captureInstallPrompt(event: Event) {
  event.preventDefault();
  installPrompt.value = event as InstallPromptEvent;
}
