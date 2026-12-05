<script lang="ts" setup>
const { umamiWebsiteId } = useRuntimeConfig().public

// Add the analytics script only when an id is set; an empty id disables Umami.
if (umamiWebsiteId) {
  useHead({
    script: [
      {
        src: 'https://cloud.umami.is/script.js',
        defer: true,
        'data-website-id': umamiWebsiteId
      }
    ]
  })
}
</script>

<template>
  <UApp>
    <NuxtPage />
  </UApp>
</template>
