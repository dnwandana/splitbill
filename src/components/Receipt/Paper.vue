<script lang="ts" setup>
withDefaults(defineProps<{ as?: string }>(), { as: 'div' })
</script>

<template>
  <component :is="as" class="paper" data-testid="paper">
    <slot />
  </component>
</template>
