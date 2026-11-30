import { useEffect, useRef, useState } from 'react'
import AudioVisualizer from '../../components/common/AudioVisualizer'
import CommandHUD from '../../components/interview/CommandHUD'
import HintLadder from '../../components/interview/HintLadder'
import LiveTranscript from '../../components/interview/LiveTranscript'
import StateBanner from '../../components/interview/StateBanner'
import { useInterview } from '../../context/InterviewContext'

export default function LiveInterview() {
  const {
    setup,
    sessionId,
    state,
    questionText,
    hintLevel,
    hints,
    transcript,
    questionIndex,
    totalQuestions,
    remainingSec,
    micMuted,
    micStream,
    connectionStatus,
    error,
    isPaused,
    voiceStopRequested,
    lastVoiceCommandLabel,
    startInterview,
    sendTextAnswer,
    sendCommand,
    switchToText,
    confirmStop,
    cancelStop,
  } = useInterview()

  const [answer, setAnswer] = useState('')
  const [lastCommand, setLastCommand] = useState('')
  const [localError, setLocalError] = useState('')
  const stopDialogRef = useRef(null)
  const isTextMode = setup?.mode === 'Text'
  const visibleCommand = lastCommand || lastVoiceCommandLabel
  const AudioContextClass = typeof window !== 'undefined'
    ? window.AudioContext || window.webkitAudioContext
    : null
  const audioSupported = Boolean(
    AudioContextClass
    && 'audioWorklet' in AudioContextClass.prototype
    && navigator.mediaDevices?.getUserMedia
    && typeof AudioWorkletNode !== 'undefined',
  )

  useEffect(() => {
    if (sessionId || !setup) return
    startInterview(setup).catch((startError) => setLocalError(startError.message))
  }, [sessionId, setup, startInterview])

  useEffect(() => {
    if (!voiceStopRequested) return
    stopDialogRef.current?.showModal()
  }, [voiceStopRequested])

  const submitAnswer = (event) => {
    event.preventDefault()
    if (!answer.trim()) return
    sendTextAnswer(answer)
    setAnswer('')
  }

  const runCommand = (command) => {
    setLastCommand(command)
    sendCommand(command)
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-5xl flex-col gap-4 bg-slate-50 px-3 py-5 text-slate-900 sm:px-6 sm:py-8">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">TalkReady</p>
          <h1 className="text-xl font-bold sm:text-2xl">Live interview</h1>
        </div>
        {connectionStatus !== 'connected' && (
          <p className="rounded-full bg-amber-100 px-3 py-1.5 text-sm font-medium text-amber-950" role="status">
            Reconnecting…
          </p>
        )}
      </header>

      <StateBanner
        state={state}
        questionIndex={questionIndex}
        totalQuestions={totalQuestions}
        remainingSec={remainingSec}
      />

      {!audioSupported && !isTextMode && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950" role="alert">
          Voice capture is unavailable because this browser does not support AudioWorklet or microphone access. Switch to Text mode to continue.
          <button type="button" onClick={switchToText} className="ml-2 font-semibold underline">Switch to Text mode</button>
        </div>
      )}

      {(error || localError) && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900" role="alert">
          {error || localError}
          {!isTextMode && (
            <button type="button" onClick={switchToText} className="ml-2 font-semibold underline">
              Switch to Text mode
            </button>
          )}
        </div>
      )}

      {isPaused && (
        <div className="rounded-xl bg-slate-900 p-3 text-center text-sm font-semibold text-white" role="status">
          Interview paused
        </div>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
          {state === 'HINT' ? 'Interviewer hint' : 'Current prompt'}
        </p>
        <h2 className="text-lg font-semibold leading-relaxed sm:text-xl">
          {questionText || 'Connecting to your interview…'}
        </h2>
      </section>

      <AudioVisualizer stream={micStream} active={state === 'LISTEN'} muted={micMuted || isTextMode} />
      <LiveTranscript transcript={transcript} />

      {isTextMode && (
        <form onSubmit={submitAnswer} className="rounded-2xl border border-slate-200 bg-white p-4">
          <label htmlFor="interview-answer" className="mb-2 block text-sm font-semibold">Your answer</label>
          <textarea
            id="interview-answer"
            value={answer}
            onChange={(event) => setAnswer(event.target.value)}
            rows={4}
            className="w-full resize-y rounded-xl border border-slate-300 p-3 text-base outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-100"
            placeholder="Type your answer…"
          />
          <button
            type="submit"
            disabled={!answer.trim() || state !== 'LISTEN'}
            className="mt-3 min-h-11 rounded-xl bg-teal-800 px-5 py-2 font-semibold text-white hover:bg-teal-900 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Submit answer
          </button>
        </form>
      )}

      <div className="grid gap-4 md:grid-cols-[1fr_1.2fr]">
        <HintLadder hintLevel={hintLevel} hints={hints} onRequestHint={() => runCommand('hint')} />
        <CommandHUD lastCommand={visibleCommand} />
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-sm font-semibold">Interview controls</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          <button type="button" onClick={() => runCommand('repeat')} className="min-h-11 rounded-xl border border-slate-300 px-3 text-sm font-semibold hover:bg-slate-50">Repeat</button>
          <button type="button" onClick={() => runCommand('hint')} className="min-h-11 rounded-xl border border-slate-300 px-3 text-sm font-semibold hover:bg-slate-50">Hint</button>
          <button type="button" onClick={() => runCommand('skip')} className="min-h-11 rounded-xl border border-slate-300 px-3 text-sm font-semibold hover:bg-slate-50">Skip</button>
          <button type="button" onClick={() => runCommand(isPaused ? 'resume' : 'pause')} className="min-h-11 rounded-xl border border-slate-300 px-3 text-sm font-semibold hover:bg-slate-50">
            {isPaused ? 'Resume' : 'Pause'}
          </button>
          <button type="button" onClick={() => stopDialogRef.current?.showModal()} className="col-span-2 min-h-11 rounded-xl bg-red-700 px-3 text-sm font-semibold text-white hover:bg-red-800 sm:col-span-1">
            Stop
          </button>
        </div>
      </section>

      <dialog
        ref={stopDialogRef}
        onCancel={() => cancelStop?.()}
        className="w-[calc(100%-2rem)] max-w-sm rounded-2xl p-0 shadow-2xl backdrop:bg-slate-950/50"
      >
        <div className="p-5">
          <h2 className="text-lg font-bold">Stop this interview?</h2>
          <p className="mt-2 text-sm text-slate-600">Your current session will end.</p>
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                stopDialogRef.current?.close()
                cancelStop?.()
              }}
              className="min-h-10 rounded-lg border border-slate-300 px-4 text-sm font-semibold"
            >
              Keep going
            </button>
            <button
              type="button"
              onClick={() => {
                stopDialogRef.current?.close()
                confirmStop ? confirmStop() : runCommand('stop')
              }}
              className="min-h-10 rounded-lg bg-red-700 px-4 text-sm font-semibold text-white"
            >
              Stop interview
            </button>
          </div>
        </div>
      </dialog>
    </main>
  )
}
