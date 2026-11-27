<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { installMode } from '../engine/install-hint';
import { installPrompt } from './useInstall';

const key = 'cauldron-install-hint';
const mounted = ref(false);
const dismissed = ref(false);
const installed = ref(false);
const environment = ref({ standalone: false, coarse: false, userAgent: '', platform: '', maxTouchPoints: 0 });

onMounted(() => {
  const nav = navigator as Navigator & { standalone?: boolean };
  try { dismissed.value = localStorage.getItem(key) === 'dismissed'; } catch { dismissed.value = false; }
  environment.value = {
    standalone: matchMedia('(display-mode: standalone)').matches || nav.standalone === true,
    coarse: matchMedia('(pointer: coarse)').matches,
    userAgent: nav.userAgent, platform: nav.platform, maxTouchPoints: nav.maxTouchPoints,
  };
  mounted.value = true;
});

const mode = computed(() => mounted.value && !installed.value
  ? installMode({ ...environment.value, dismissed: dismissed.value, hasPrompt: Boolean(installPrompt.value) })
  : null);

async function install() {
  const event = installPrompt.value;
  if (!event) return;
  await event.prompt();
  if ((await event.userChoice).outcome === 'accepted') installed.value = true;
  installPrompt.value = undefined;
}
function dismiss() {
  dismissed.value = true;
  try { localStorage.setItem(key, 'dismissed'); } catch { /* hidden for this visit only */ }
}
</script>

<template>
  <aside v-if="mode" class="install-hint" aria-label="Install Cauldron">
    <p v-if="mode === 'prompt'">Install Cauldron for quick access at the table.</p>
    <p v-else>Install Cauldron: tap Share, then Add to Home Screen.</p>
    <div class="actions">
      <button v-if="mode === 'prompt'" type="button" class="button button-primary" @click="install">Install</button>
      <button type="button" class="button button-secondary" @click="dismiss">Not now</button>
    </div>
  </aside>
</template>
