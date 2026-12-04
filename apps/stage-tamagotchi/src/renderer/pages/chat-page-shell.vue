<template>
  <div
    data-testid="desktop-chat-page-shell"
    :class="[
      'h-full w-full overflow-hidden pt-11',
      'bong-chat-shell bg-neutral-50 dark:bg-neutral-950',
    ]"
    :style="{
      overflow: 'hidden',
    }"
  >
    <slot />
  </div>
</template>

<style scoped>
.bong-chat-shell { background: radial-gradient(ellipse at 8% 0%, #dcece6 0%, transparent 55%), #f7faf8; }
:global(.dark) .bong-chat-shell { background: radial-gradient(ellipse at 8% 0%, #183c38 0%, transparent 55%), #111c1b; }
</style>
