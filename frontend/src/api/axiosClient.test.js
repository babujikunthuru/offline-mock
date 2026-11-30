import { AxiosError } from 'axios'
import { afterEach, describe, expect, it, vi } from 'vitest'
import axiosClient from './axiosClient'

const originalAdapter = axiosClient.defaults.adapter

afterEach(() => {
  axiosClient.defaults.adapter = originalAdapter
  localStorage.clear()
})

describe('axiosClient', () => {
  it('adds the stored bearer token and unwraps the API data envelope', async () => {
    localStorage.setItem('talkready-token', 'session-token')
    axiosClient.defaults.adapter = vi.fn(async (config) => ({
      config,
      data: { success: true, data: { value: 'ready' } },
      headers: {},
      status: 200,
      statusText: 'OK',
    }))

    await expect(axiosClient.get('/example')).resolves.toEqual({ value: 'ready' })
    expect(axiosClient.defaults.adapter.mock.calls[0][0].headers.Authorization).toBe('Bearer session-token')
  })

  it('normalizes API error envelopes', async () => {
    axiosClient.defaults.adapter = vi.fn(async (config) => {
      const response = {
        config,
        data: { success: false, error: { code: 'INVALID_INPUT', message: 'Please check the request.' } },
        headers: {},
        status: 422,
        statusText: 'Unprocessable Entity',
      }
      throw new AxiosError('Request failed', 'ERR_BAD_REQUEST', config, null, response)
    })

    await expect(axiosClient.get('/example')).rejects.toMatchObject({
      code: 'INVALID_INPUT',
      message: 'Please check the request.',
      status: 422,
    })
  })
})
