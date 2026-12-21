import Vue from 'vue'
import App from './App.vue'
import router from './router'
import auth from './components/auth/auth.js'
import './styles/theme.css'

Vue.config.productionTip = false

auth.restoreSession().finally(() => {
  new Vue({
    router,
    render: function (h) {
      return h(App)
    }
  }).$mount('#app')
})