import { fireEvent, render, screen, cleanup } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import axiosClient from '../../api/axiosClient'
import { useInterview } from '../../context/InterviewContext'
import InterviewSetup from './InterviewSetup'

vi.mock('../../api/axiosClient', () => ({ default: { get: vi.fn() } }))
vi.mock('../../context/InterviewContext', () => ({ useInterview: vi.fn() }))
vi.mock('../../components/common/AudioVisualizer', () => ({
  default: ({ onLevel }) => (
    <div>
      <button type="button" onClick={() => onLevel(-55)}>Emit quiet level</button>
      <button type="button" onClick={() => onLevel(-20)}>Emit speech level</button>
    </div>
  ),
}))

const noteSets = {
  noteSets: [
    { id: 'prebuilt-1', title: 'Java Basics', source: 'prebuilt' },
    { id: 'user-1', title: 'My Notes', source: 'user' },
  ],
}

function mockVoiceSupport(getUserMedia) {
  class TestAudioContext {}
  Object.defineProperty(TestAudioContext.prototype, 'audioWorklet', { configurable: true, value: {} })
  Object.defineProperty(window, 'AudioContext', { configurable: true, value: TestAudioContext })
  vi.stubGlobal('AudioWorkletNode', class AudioWorkletNode {})
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia },
  })
}

function renderSetup(path = '/student/setup?noteSetId=prebuilt-1') {
  return render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/student/setup" element={<InterviewSetup />} />
        <Route path="/student/interview" element={<p>Interview is ready</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('InterviewSetup', () => {
  let configureInterview
  let setPreferredMode
  let previousAudioContext
  let previousMediaDevices

  beforeEach(() => {
    vi.clearAllMocks()
    previousAudioContext = Object.getOwnPropertyDescriptor(window, 'AudioContext')
    previousMediaDevices = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices')
    localStorage.clear()
    axiosClient.get.mockImplementation((path) => (
      path === '/interview/sessions' ? Promise.resolve([]) : Promise.resolve(noteSets)
    ))
    configureInterview = vi.fn()
    setPreferredMode = vi.fn()
    useInterview.mockReturnValue({
      preferredMode: 'voice',
      setPreferredMode,
      configureInterview,
    })
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    if (previousAudioContext) Object.defineProperty(window, 'AudioContext', previousAudioContext)
    else delete window.AudioContext
    if (previousMediaDevices) Object.defineProperty(navigator, 'mediaDevices', previousMediaDevices)
    else delete navigator.mediaDevices
  })

  it('preselects a note set from the URL and keeps Voice start disabled until the check passes', async () => {
    renderSetup()

    expect(await screen.findByLabelText('Topic / note set')).toHaveValue('prebuilt-1')
    expect(screen.getByRole('button', { name: 'Start interview' })).toBeDisabled()
    expect(screen.getByText('Sessions are limited to 15 minutes.')).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Rapid-fire' })).toHaveValue('Rapidfire')
  })

  it('warns when AudioWorklet is unavailable and offers Text mode', async () => {
    class UnsupportedAudioContext {}
    Object.defineProperty(window, 'AudioContext', { configurable: true, value: UnsupportedAudioContext })
    vi.stubGlobal('AudioWorkletNode', class AudioWorkletNode {})
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn() },
    })
    renderSetup()

    expect(await screen.findByText(/Voice mode requires AudioWorklet support/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Switch to Text mode' }))
    expect(screen.getByRole('button', { name: 'Start interview' })).toBeEnabled()
  })

  it('shows a retry action when study topics fail to load', async () => {
    let noteAttempts = 0
    axiosClient.get.mockImplementation((path) => {
      if (path === '/interview/sessions') return Promise.resolve([])
      noteAttempts += 1
      return noteAttempts === 1
        ? Promise.reject(new Error('Notes unavailable'))
        : Promise.resolve(noteSets)
    })
    renderSetup()

    expect(await screen.findByRole('alert')).toHaveTextContent('Notes unavailable')
    expect(screen.getByRole('button', { name: 'Start interview' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading topics' }))

    expect(await screen.findByLabelText('Topic / note set')).toHaveValue('prebuilt-1')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('surfaces an existing active interview and offers to resume it', async () => {
    axiosClient.get.mockImplementation((path) => (
      path === '/interview/sessions'
        ? Promise.resolve([{ id: 'session-existing', status: 'paused', noteSetTitle: 'React' }])
        : Promise.resolve(noteSets)
    ))
    renderSetup()

    expect(await screen.findByText('You have an interview to resume')).toBeInTheDocument()
    expect(screen.getByText('React · paused')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Resume active interview' })).toBeEnabled()
  })

  it('shows mic permission steps and lets the student switch to Text mode', async () => {
    mockVoiceSupport(vi.fn().mockRejectedValue(Object.assign(new Error('Denied'), { name: 'NotAllowedError' })))
    renderSetup()

    fireEvent.click(await screen.findByRole('button', { name: 'Start microphone check' }))
    expect(await screen.findByText(/Microphone access was denied/)).toBeInTheDocument()
    expect(screen.getByText(/Set Microphone to Allow/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Switch to Text mode' }))

    const startButton = screen.getByRole('button', { name: 'Start interview' })
    expect(startButton).toBeEnabled()
    fireEvent.click(startButton)

    expect(await screen.findByText('Interview is ready')).toBeInTheDocument()
    expect(configureInterview).toHaveBeenCalledWith({
      noteSetId: 'prebuilt-1',
      style: 'Standard',
      questionCount: 5,
      mode: 'Text',
    })
    expect(setPreferredMode).toHaveBeenCalledWith('text')
  })

  it('passes the ambient and speech checks, stops the stream, and stores the setup before navigating', async () => {
    const track = { stop: vi.fn() }
    const stream = { getTracks: () => [track] }
    mockVoiceSupport(vi.fn().mockResolvedValue(stream))
    renderSetup()

    fireEvent.click(await screen.findByRole('button', { name: 'Start microphone check' }))
    expect(await screen.findByText(/Microphone connected/)).toBeInTheDocument()
    for (let index = 0; index < 6; index++) fireEvent.click(screen.getByRole('button', { name: 'Emit quiet level' }))

    expect(await screen.findByRole('button', { name: 'Begin speech test' }, { timeout: 5000 })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Begin speech test' }))
    expect(screen.getByRole('button', { name: 'Start interview' })).toBeDisabled()
    for (let index = 0; index < 6; index++) fireEvent.click(screen.getByRole('button', { name: 'Emit speech level' }))

    expect(await screen.findByText(/Microphone input check passed/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Start interview' }))
    expect(await screen.findByText('Interview is ready')).toBeInTheDocument()
    expect(track.stop).toHaveBeenCalledOnce()
    expect(configureInterview).toHaveBeenCalledWith({
      noteSetId: 'prebuilt-1',
      style: 'Standard',
      questionCount: 5,
      mode: 'Voice',
    })
    expect(JSON.parse(localStorage.getItem('talkready-interview-setup'))).toMatchObject({
      noteSetId: 'prebuilt-1',
      style: 'Standard',
      questionCount: 5,
      mode: 'voice',
    })
  })
})
