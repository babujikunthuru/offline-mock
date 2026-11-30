import { io } from 'socket.io-client'

let socket = null
let activeToken = null
let socketStatus = 'offline'
const statusListeners = new Set()

function publishStatus(nextStatus) {
  socketStatus = nextStatus
  statusListeners.forEach((listener) => listener(nextStatus))
}

export function connectSocket(token) {
  if (socket && activeToken === token) {
    if (!socket.connected && !socket.active) socket.connect()
    publishStatus(socket.connected ? 'connected' : 'reconnecting')
    return socket
  }

  if (socket) disconnectSocket()

  socket = io({
    auth: { token },
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 500,
    reconnectionDelayMax: 5000,
    randomizationFactor: 0.5,
  })
  activeToken = token
  publishStatus('reconnecting')

  socket.on('connect', () => publishStatus('connected'))
  socket.on('disconnect', (reason) => {
    publishStatus(reason === 'io client disconnect' || reason === 'io server disconnect'
      ? 'offline'
      : 'reconnecting')
  })
  socket.on('connect_error', () => publishStatus('reconnecting'))
  socket.io.on('reconnect_attempt', () => publishStatus('reconnecting'))
  socket.io.on('reconnect', () => publishStatus('connected'))
  socket.io.on('reconnect_failed', () => publishStatus('offline'))

  return socket
}

export function disconnectSocket() {
  const currentSocket = socket
  socket = null
  activeToken = null
  if (currentSocket) {
    currentSocket.removeAllListeners()
    currentSocket.io.removeAllListeners()
    currentSocket.disconnect()
  }
  publishStatus('offline')
}

export function getSocket() {
  return socket
}

export function getSocketStatus() {
  return socketStatus
}

export function subscribeSocketStatus(listener) {
  statusListeners.add(listener)
  listener(socketStatus)
  return () => statusListeners.delete(listener)
}
