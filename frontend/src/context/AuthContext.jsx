import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import axiosClient from '../api/axiosClient'
import { disconnectSocket } from '../api/socketClient'

const AuthContext = createContext(null)
const TOKEN_KEY = 'talkready-token'

function roleCacheKey(token) {
  let fingerprint = 2166136261
  for (let index = 0; index < token.length; index++) {
    fingerprint = Math.imul(fingerprint ^ token.charCodeAt(index), 16777619)
  }
  return `talkready-role-${(fingerprint >>> 0).toString(36)}`
}

function normalizeUser(payload) {
  return payload?.user ?? payload?.data?.user ?? payload?.data ?? payload
}

function cacheRole(token, user) {
  if (token && user?.role) localStorage.setItem(roleCacheKey(token), user.role)
}

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY))
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [authError, setAuthError] = useState(null)
  const refreshPromise = useRef(null)

  const refresh = useCallback(() => {
    if (refreshPromise.current) return refreshPromise.current
    const storedToken = localStorage.getItem(TOKEN_KEY)
    if (!storedToken) {
      setToken(null)
      setUser(null)
      setLoading(false)
      return Promise.resolve(null)
    }

    setToken(storedToken)
    setLoading(true)
    const request = axiosClient.get('/auth/me')
      .then((payload) => {
        const nextUser = normalizeUser(payload)
        if (!nextUser?.role) throw new Error('The server did not return your account role.')
        cacheRole(storedToken, nextUser)
        setUser(nextUser)
        setAuthError(null)
        return nextUser
      })
      .catch((error) => {
        const cachedRole = localStorage.getItem(roleCacheKey(storedToken))
        if (error.status !== 401 && cachedRole) {
          const cachedUser = { role: cachedRole }
          setUser(cachedUser)
          setAuthError(error)
          return cachedUser
        }
        setToken(localStorage.getItem(TOKEN_KEY))
        setUser(null)
        setAuthError(error)
        return null
      })
      .finally(() => {
        setLoading(false)
        refreshPromise.current = null
      })

    refreshPromise.current = request
    return request
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  const establishSession = useCallback(async (response) => {
    const payload = response?.data ?? response
    const nextToken = payload?.token
    if (!nextToken) throw new Error('The server response did not include a sign-in token.')

    localStorage.setItem(TOKEN_KEY, nextToken)
    setToken(nextToken)
    let nextUser = normalizeUser(payload)
    try {
      if (!nextUser?.role) nextUser = normalizeUser(await axiosClient.get('/auth/me'))
    } catch (error) {
      localStorage.removeItem(TOKEN_KEY)
      localStorage.removeItem(roleCacheKey(nextToken))
      setToken(null)
      setUser(null)
      throw error
    }
    if (!nextUser?.role) {
      localStorage.removeItem(TOKEN_KEY)
      setToken(null)
      throw new Error('The server did not return your account role.')
    }

    cacheRole(nextToken, nextUser)
    setUser(nextUser)
    setAuthError(null)
    setLoading(false)
    return nextUser
  }, [])

  const login = useCallback(async (credentials) => {
    const response = await axiosClient.post('/auth/login', credentials)
    return establishSession(response)
  }, [establishSession])

  const register = useCallback(async (details) => {
    const response = await axiosClient.post('/auth/register', details)
    const payload = response?.data ?? response
    if (payload?.token) return establishSession(payload)
    return login({ email: details.email, password: details.password })
  }, [establishSession, login])

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY)
    setToken(null)
    setUser(null)
    setAuthError(null)
    setLoading(false)
    disconnectSocket()
  }, [])

  const value = useMemo(() => ({
    user,
    token,
    role: user?.role ?? null,
    loading,
    authError,
    login,
    register,
    logout,
    refresh,
  }), [user, token, loading, authError, login, register, logout, refresh])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}
