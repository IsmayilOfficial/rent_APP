import Vue from 'vue'
import { HTTP, SetHeader, ClearHeader } from './../../http-common'

const user = Vue.observable({
  roles: [],
  username: '',
  displayName: '',
  title: '',
  company: '',
  token: '',
  roleSwitchEnabled: false,
  authenticated: false
})

let restorePromise = null

function applyUserPayload(data) {
  user.username = data.username
  user.displayName = data.displayName || data.username
  user.title = data.title || ''
  user.company = data.company || ''
  user.roles = Array.isArray(data.roles) ? data.roles : []
  user.roleSwitchEnabled = Boolean(data.roleSwitchEnabled)
  user.authenticated = true
  if (data.token) {
    user.token = data.token
    SetHeader({ Authorization: `Bearer ${data.token}` })
  }
}

export default {
  state: user,
  restoreSession: function () {
    if (user.authenticated) return Promise.resolve(true)
    if (restorePromise) return restorePromise
    restorePromise = HTTP({})
      .get('auth/session')
      .then((response) => {
        const data = response.data
        if (!data || !data.authenticated) {
          user.authenticated = false
          user.roleSwitchEnabled = Boolean(data && data.roleSwitchEnabled)
          return false
        }
        applyUserPayload(data)
        return true
      })
      .catch(() => {
        user.authenticated = false
        return false
      })
      .finally(() => {
        restorePromise = null
      })
    return restorePromise
  },
  login: function (username, password) {
    return HTTP({})
      .post('auth/login', { username, password })
      .then((response) => {
        const data = response.data
        applyUserPayload(data)
        return data
      })
  },
  switchRole: function (targetRole) {
    return HTTP()
      .post('auth/switch-role', { role: targetRole })
      .then((response) => {
        const data = response.data
        applyUserPayload(data)
        return data
      })
  },
  logout: function () {
    HTTP().post('auth/logout').catch(() => {})
    ClearHeader()
    user.token = ''
    user.roles = []
    user.username = ''
    user.displayName = ''
    user.title = ''
    user.company = ''
    user.roleSwitchEnabled = false
    user.authenticated = false
  },
  hasAnyOf: function (roles) {
    const list = Array.isArray(roles) ? roles : [roles]
    return !!user.roles.find((role) => list.includes(role))
  },
  isClerk: function () {
    return user.roles.includes('ROLE_CLERK')
  },
  canSwitchRole: function () {
    return Boolean(user.authenticated && user.roleSwitchEnabled)
  },
  authenticated: function () {
    return user.authenticated
  },
  getUserName: function () {
    return user.displayName || user.username
  },
  getRoleLabel: function () {
    if (user.roles.includes('ROLE_CLERK')) return 'Rental Clerk'
    if (user.roles.includes('ROLE_SITE_ENGINEER')) return 'Site Engineer'
    return user.title || 'Member'
  }
}