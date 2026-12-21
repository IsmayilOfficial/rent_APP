<template>
  <div style="display: flex; flex-direction: column; gap: 20px;">
    <div class="page-header">
      <div>
        <h1 class="page-title">New purchase order</h1>
        <p class="page-subtitle">Check real-time availability, pick an equipment model, and submit delivery details.</p>
      </div>
    </div>

    <order-creation />
  </div>
</template>

<script>
import OrderCreation from '@/components/sales/OrderCreation.vue'

export default {
  name: 'NewOrderView',
  components: {
    OrderCreation
  }
}
</script>
