<template>
  <div class="login-shell">
    <div class="login-form-side">
      <div>
        <span class="brand-mark">
          <span class="brand-accent-square" aria-hidden="true"></span>
          <span>RentIt</span>
        </span>
      </div>

      <div class="login-form-inner">
        <div>
          <h1 class="login-heading">Sign in to RentIt</h1>
          <p class="login-sub">Manage equipment reservations, purchase orders, and yard dispatch.</p>
        </div>

        <form @submit.prevent="submitLogin" novalidate style="display: flex; flex-direction: column; gap: 16px;">
          <div v-if="error" class="alert-error" role="alert">
            {{ error }}
          </div>

          <div class="field">
            <label class="field-label" for="login-username">Username</label>
            <input
              id="login-username"
              v-model.trim="username"
              class="input"
              type="text"
              autocomplete="username"
              placeholder="Enter username"
              required
            />
          </div>

          <div class="field">
            <div style="display: flex; justify-content: space-between; align-items: center;">
              <label class="field-label" for="login-password">Password</label>
              <button
                type="button"
                class="btn-ghost"
                style="border: 0; padding: 0; font-size: 12px; cursor: pointer;"
                @click="showPassword = !showPassword"
              >
                {{ showPassword ? 'Hide' : 'Show' }}
              </button>
            </div>
            <input
              id="login-password"
              v-model="password"
              class="input"
              :type="showPassword ? 'text' : 'password'"
              autocomplete="current-password"
              placeholder="Enter password"
              required
            />
          </div>

          <button type="submit" class="btn btn-primary btn-full" :disabled="submitting">
            {{ submitting ? 'Signing in...' : 'Sign in' }}
          </button>
        </form>

        <div class="demo-accounts">
          <span class="demo-label">Quick access demo accounts</span>
          <div class="demo-grid">
            <button type="button" class="demo-btn" @click="fillAndSignIn('clerk1', 'clerk1')">
              <span class="demo-btn-role">Rental Clerk</span>
              <span class="demo-btn-cred">clerk1 / clerk1</span>
            </button>
            <button type="button" class="demo-btn" @click="fillAndSignIn('site-engineer', 'password')">
              <span class="demo-btn-role">Site Engineer</span>
              <span class="demo-btn-cred">site-engineer / password</span>
            </button>
          </div>
        </div>
      </div>

      <div class="surface-meta">
        RentIt Depot Operations · Local workspace
      </div>
    </div>

    <div class="login-media-side">
      <img
        src="/images/rentit-yard.jpg"
        alt="Rows of amber heavy excavators parked in a concrete equipment yard"
        class="login-media-img"
        referrerpolicy="no-referrer"
      />
      <div class="login-media-scrim">
        <p class="login-media-quote">Keep every machine scheduled, dispatched, and accounted for.</p>
        <p class="login-media-caption">Unified purchase orders, extensions, yard dispatch, and invoicing for clerks and site engineers.</p>
      </div>
    </div>
  </div>
</template>

<script>
import auth from './auth'
import { notify } from '../../utils/notify'

export default {
  name: 'Login',
  data() {
    return {
      username: '',
      password: '',
      showPassword: false,
      submitting: false,
      error: ''
    }
  },
  methods: {
    fillAndSignIn(user, pass) {
      this.username = user
      this.password = pass
      this.submitLogin()
    },
    submitLogin() {
      this.error = ''
      if (!this.username || !this.password) {
        this.error = 'Enter both your username and password.'
        return
      }
      this.submitting = true
      auth
        .login(this.username, this.password)
        .then((user) => {
          notify(`Signed in as ${user.displayName || user.username}.`, 'success')
          this.$router.push('/')
        })
        .catch((err) => {
          const msg =
            err && err.response && err.response.data && err.response.data.error
              ? err.response.data.error
              : 'Unable to sign in. Please check your credentials.'
          this.error = msg
        })
        .finally(() => {
          this.submitting = false
        })
    }
  }
}
</script>
