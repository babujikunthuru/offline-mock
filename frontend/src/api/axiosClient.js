import axios from 'axios'

const axiosClient = axios.create({
  baseURL: '/api',
  timeout: 10000,
})

axiosClient.interceptors.request.use((config) => {
  const token = localStorage.getItem('talkready-token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

axiosClient.interceptors.response.use(
  (response) => {
    const body = response.data
    if (body?.success === false) {
      const error = new Error(body.error?.message || 'The request could not be completed.')
      error.code = body.error?.code || 'REQUEST_FAILED'
      error.status = response.status
      return Promise.reject(error)
    }
    return body?.data ?? body
  },
  (requestError) => {
    const status = requestError.response?.status
    const body = requestError.response?.data
    if (status === 401) {
      localStorage.removeItem('talkready-token')
      if (!['/login', '/register'].includes(window.location.pathname)) {
        window.location.assign('/login')
      }
    }

    const error = new Error(
      body?.error?.message
      || body?.message
      || (status ? `Request failed (${status}).` : 'The server could not be reached. Check your connection.'),
    )
    error.code = body?.error?.code || body?.code || requestError.code || 'REQUEST_FAILED'
    error.status = status
    return Promise.reject(error)
  },
)

export default axiosClient
