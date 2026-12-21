import axios from 'axios'

let authHeaders = {}

export const HTTP = (otherHeader) => {
  return axios.create({
    baseURL: '/api/',
    withCredentials: true,
    headers: otherHeader || authHeaders
  })
}

export const SetHeader = (param) => {
  authHeaders = param || {}
}

export const ClearHeader = () => {
  authHeaders = {}
}