// @ts-check
import withNuxt from './.nuxt/eslint.config.mjs'

export default withNuxt(
  // The shadcn-vue files have optional props with no default value.
  { files: ['src/components/ui/**/*.vue'], rules: { 'vue/require-default-prop': 'off' } }
)
