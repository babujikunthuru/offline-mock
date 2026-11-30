export function getAdminToken() {
  return localStorage.getItem('talkready-token') || ''
}

function unwrap(body) {
  if (body?.success === false) {
    const error = new Error(body.error?.message || 'The request failed.')
    error.code = body.error?.code
    throw error
  }
  return body?.data ?? body
}

export async function adminRequest(path, { method = 'GET', body, signal } = {}) {
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData
  const response = await fetch(path, {
    method,
    signal,
    headers: {
      Authorization: `Bearer ${getAdminToken()}`,
      ...(body && !isFormData ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: isFormData ? body : JSON.stringify(body) } : {}),
  })

  let payload
  try {
    payload = await response.json()
  } catch {
    throw new Error(response.ok ? 'The server returned an unreadable response.' : `Request failed (${response.status}).`)
  }

  if (!response.ok) {
    const error = new Error(payload?.error?.message || `Request failed (${response.status}).`)
    error.status = response.status
    error.code = payload?.error?.code
    throw error
  }

  return unwrap(payload)
}

export function uploadAdminFile(path, formData, onProgress) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()
    request.open('POST', path)
    request.setRequestHeader('Authorization', `Bearer ${getAdminToken()}`)
    request.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable && typeof onProgress === 'function') {
        onProgress(Math.round((event.loaded / event.total) * 100))
      }
    })
    request.addEventListener('error', () => reject(new Error('Upload failed because the server could not be reached.')))
    request.addEventListener('abort', () => reject(new Error('Upload was cancelled.')))
    request.addEventListener('load', () => {
      let payload
      try {
        payload = JSON.parse(request.responseText)
      } catch {
        reject(new Error(request.status >= 200 && request.status < 300
          ? 'The server returned an unreadable response.'
          : `Upload failed (${request.status}).`))
        return
      }

      try {
        if (request.status < 200 || request.status >= 300) {
          const error = new Error(payload?.error?.message || `Upload failed (${request.status}).`)
          error.status = request.status
          error.code = payload?.error?.code
          throw error
        }
        resolve(unwrap(payload))
      } catch (error) {
        reject(error)
      }
    })
    request.send(formData)
  })
}
