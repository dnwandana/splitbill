<script lang="ts" setup>
import { useStep, useStepGuard } from '../composables/useStep'

const TITLE = 'SplitBill: Split the bill by item.'
const DESCRIPTION =
  'Take a photo of the receipt. An AI model reads the items, and you tap who had what. Each person sees their share with tax and service. Free, with no account.'

useSeoMeta({
  title: TITLE,
  description: DESCRIPTION,
  ogTitle: TITLE,
  ogDescription: DESCRIPTION,
  twitterTitle: TITLE,
  twitterCard: 'summary',
  ogUrl: 'https://splitbill.wandana.dev/'
})

useHead({
  link: [{ rel: 'canonical', href: 'https://splitbill.wandana.dev/' }],
  script: [
    {
      type: 'application/ld+json',
      innerHTML: JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: 'SplitBill',
        url: 'https://splitbill.wandana.dev/',
        applicationCategory: 'FinanceApplication',
        operatingSystem: 'Web',
        description: DESCRIPTION,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }
      })
    }
  ]
})

useStepGuard()
const { step } = useStep()
</script>

<template>
  <BillStart v-if="step === 'start'" />
  <BillPhoto v-else-if="step === 'photo'" />
  <BillPeople v-else-if="step === 'people'" />
  <BillReview v-else-if="step === 'review'" />
  <BillAssign v-else-if="step === 'assign'" />
  <BillResults v-else-if="step === 'results'" />
</template>
