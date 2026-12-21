import Vue from 'vue'

let nextId = 1
export const notifyState = Vue.observable({
  items: []
})

export function notify(message, type = 'success') {
  const id = nextId++
  notifyState.items.push({ id, message, type })
  window.setTimeout(() => {
    dismissNotification(id)
  }, 3800)
}

export function dismissNotification(id) {
  const idx = notifyState.items.findIndex((i) => i.id === id)
  if (idx !== -1) {
    notifyState.items.splice(idx, 1)
  }
}
