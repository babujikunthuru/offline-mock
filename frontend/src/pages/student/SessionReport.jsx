import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import FillerHighlighter from '../../components/coaching/FillerHighlighter'
import SayItBetterCard from '../../components/coaching/SayItBetterCard'
import ScoreBreakdown from '../../components/coaching/ScoreBreakdown'
import { countFillers } from '../../utils/fillers'
import { cacheData, getCachedData } from '../../utils/indexedDb'
import './SessionReport.css'

function unwrapEnvelope(body) {
  if (body && body.success === false) {
    const error = new Error(body.error?.message || 'The report could not be loaded.')
    error.code = body.error?.code
    throw error
  }
  return body?.data ?? body
}

async function apiRequest(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      Authorization: `Bearer ${localStorage.getItem('talkready-token') || ''}`,
      ...options.headers,
    },
  })

  let body
  try {
    body = await response.json()
  } catch {
    throw new Error(response.ok ? 'The server returned an unreadable response.' : `Request failed (${response.status}).`)
  }

  if (!response.ok) {
    const error = new Error(body?.error?.message || `Request failed (${response.status}).`)
    error.status = response.status
    error.code = body?.error?.code
    throw error
  }

  return unwrapEnvelope(body)
}

function answerList(report) {
  if (Array.isArray(report?.answers)) return report.answers
  if (Array.isArray(report?.questions)) return report.questions
  return []
}

function questionId(answer) {
  const id = answer?.questionId ?? answer?.qid ?? answer?.question?._id ?? answer?.question?.id ?? answer?._id
  return typeof id === 'object' && id !== null ? id._id ?? id.id ?? '' : id ?? ''
}

function questionText(answer) {
  return answer?.questionText ?? answer?.question?.text ?? answer?.prompt ?? answer?.text ?? 'Question'
}

function answerTranscript(answer) {
  return answer?.transcript ?? answer?.answer ?? ''
}

function valueLabel(value) {
  return value === null || value === undefined || value === '' ? '—' : String(value)
}

function signedDelta(value) {
  if (value === null || value === undefined) return '—'
  const number = Number(value)
  if (!Number.isFinite(number)) return String(value)
  return `${number > 0 ? '+' : ''}${value}`
}

function DeltaValue({ label, value }) {
  const number = Number(value)
  const tone = Number.isFinite(number) && number > 0
    ? 'text-emerald-800'
    : Number.isFinite(number) && number < 0
      ? 'text-red-800'
      : 'text-slate-700'
  return (
    <div className="rounded-xl bg-white p-3">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={`mt-1 text-lg font-bold tabular-nums ${tone}`}>{signedDelta(value)}</p>
    </div>
  )
}

function WpmGauge({ value }) {
  const wpm = Number(value)
  const valid = Number.isFinite(wpm)
  const position = valid ? Math.max(0, Math.min(100, (wpm / 200) * 100)) : 0
  return (
    <div className="min-w-40">
      <div className="mb-1 flex justify-between text-xs text-slate-600">
        <span>Speaking pace</span>
        <span className="font-semibold tabular-nums">{valid ? `${value} WPM` : '—'}</span>
      </div>
      <div className="relative h-2 rounded-full bg-slate-200" role="meter" aria-label="Words per minute" aria-valuemin="0" aria-valuemax="200" aria-valuenow={valid ? wpm : 0}>
        <div className="absolute left-[55%] h-2 w-[20%] rounded-full bg-emerald-300" title="Target: 110–150 WPM" />
        {valid && <span className="absolute top-[-3px] h-4 w-1 rounded bg-slate-900" style={{ left: `${position}%` }} />}
      </div>
      <p className="mt-1 text-[11px] text-slate-500">Target zone: 110–150 WPM</p>
    </div>
  )
}

function RetryDialog({ sessionId, question, onClose, onResult }) {
  const [transcript, setTranscript] = useState('')
  const [wpm, setWpm] = useState('')
  const [fillerCount, setFillerCount] = useState('')
  const [longPauseCount, setLongPauseCount] = useState('')
  const [avgConfidence, setAvgConfidence] = useState('')
  const [durationSec, setDurationSec] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const submit = async (event) => {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    try {
      const body = await apiRequest(
        `/api/interview/${encodeURIComponent(sessionId)}/retry/${encodeURIComponent(questionId(question))}`,
        {
          method: 'POST',
          body: JSON.stringify({
            transcript: transcript.trim(),
            wpm: Number(wpm) || 0,
            fillerCount: Number(fillerCount) || countFillers(transcript),
            longPauseCount: Number(longPauseCount) || 0,
            avgConfidence: Number(avgConfidence) || 0,
            durationSec: Number(durationSec) || 0,
          }),
        },
      )
      onResult(body)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-slate-950/60 p-3 sm:p-6" role="presentation">
      <section role="dialog" aria-modal="true" aria-labelledby="retry-heading" className="my-auto w-full max-w-2xl rounded-2xl bg-white p-4 shadow-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="retry-heading" className="text-xl font-bold">Retry question</h2>
            <p className="mt-1 text-sm text-slate-600">{questionText(question)}</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg px-3 py-1 text-2xl leading-none text-slate-500 hover:bg-slate-100" aria-label="Close retry dialog">×</button>
        </div>
        <form onSubmit={submit} className="mt-4 space-y-3">
          <label className="block text-sm font-semibold" htmlFor="retry-transcript">Your new answer</label>
          <textarea
            id="retry-transcript"
            value={transcript}
            onChange={(event) => setTranscript(event.target.value)}
            rows={5}
            required
            className="w-full rounded-xl border border-slate-300 p-3 text-sm focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-100"
            placeholder="Type or record your improved answer…"
          />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {[
              ['retry-wpm', 'WPM', wpm, setWpm],
              ['retry-fillers', 'Filler count', fillerCount, setFillerCount],
              ['retry-pauses', 'Long pauses', longPauseCount, setLongPauseCount],
              ['retry-confidence', 'Avg. confidence', avgConfidence, setAvgConfidence],
              ['retry-duration', 'Duration (sec)', durationSec, setDurationSec],
            ].map(([id, label, value, setter]) => (
              <label key={id} className="block text-xs font-medium text-slate-600" htmlFor={id}>
                {label}
                <input
                  id={id}
                  type="number"
                  min="0"
                  step="any"
                  value={value}
                  onChange={(event) => setter(event.target.value)}
                  className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-2 text-sm text-slate-900"
                />
              </label>
            ))}
          </div>
          {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="min-h-10 rounded-xl border border-slate-300 px-4 text-sm font-semibold">Cancel</button>
            <button type="submit" disabled={submitting || !transcript.trim()} className="min-h-10 rounded-xl bg-teal-800 px-4 text-sm font-semibold text-white disabled:opacity-50">
              {submitting ? 'Scoring…' : 'Submit retry'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

export default function SessionReport() {
  const { id: routeId } = useParams()
  const navigate = useNavigate()
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [error, setError] = useState('')
  const [offlineCopy, setOfflineCopy] = useState(false)
  const [cacheWarning, setCacheWarning] = useState('')
  const [retryQuestion, setRetryQuestion] = useState(null)
  const [retryResult, setRetryResult] = useState(null)

  const loadReport = useCallback(async (signal) => {
    setLoading(true)
    setError('')
    setNotFound(false)

    try {
      const result = await apiRequest(`/api/interview/${encodeURIComponent(routeId)}/report`, { signal })
      if (!signal.aborted) {
        setReport(result)
        setOfflineCopy(false)
        cacheData(`report:${routeId}`, result).catch((cacheError) => {
          if (!signal.aborted) setCacheWarning(`Could not save an offline report copy: ${cacheError.message}`)
        })
      }
    } catch (requestError) {
      if (signal.aborted) return
      if (requestError.status === 404 || requestError.code === 'NOT_FOUND') {
        setNotFound(true)
      } else if (requestError.status === 401 || requestError.status === 403) {
        setError(requestError.message)
      } else {
        try {
          const cachedReport = await getCachedData(`report:${routeId}`)
          if (cachedReport && !signal.aborted) {
            setReport(cachedReport)
            setOfflineCopy(true)
            setError('')
          } else {
            setError(requestError.message)
          }
        } catch (cacheError) {
          setError(`${requestError.message} Offline copy unavailable: ${cacheError.message}`)
        }
      }
    } finally {
      if (!signal.aborted) setLoading(false)
    }
  }, [routeId])

  useEffect(() => {
    const controller = new AbortController()
    loadReport(controller.signal)
    return () => controller.abort()
  }, [loadReport])

  const answers = useMemo(() => answerList(report), [report])
  const weights = report?.weights || report?.rubric || {}
  const contentWeight = weights.contentWeight ?? weights.content ?? report?.contentWeight ?? 0.6
  const deliveryWeight = weights.deliveryWeight ?? weights.delivery ?? report?.deliveryWeight ?? 0.4
  const overallScore = report?.overallScore ?? report?.finalScore ?? report?.totalScore

  if (loading) {
    return (
      <main className="mx-auto max-w-5xl space-y-4 px-4 py-8" aria-busy="true">
        <div className="h-8 w-64 animate-pulse rounded bg-slate-200" />
        <div className="h-36 animate-pulse rounded-2xl bg-slate-100" />
        <div className="h-28 animate-pulse rounded-2xl bg-slate-100" />
        <p className="text-sm text-slate-500">Loading your report…</p>
      </main>
    )
  }

  if (notFound) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-16 text-center">
        <h1 className="text-2xl font-bold">Report not found</h1>
        <p className="mt-2 text-slate-600">This report may not exist or may not belong to your account.</p>
        <button type="button" onClick={() => navigate('/student/dashboard')} className="mt-5 rounded-xl bg-teal-800 px-4 py-2 font-semibold text-white">Back to dashboard</button>
      </main>
    )
  }

  if (error) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-16 text-center">
        <h1 className="text-2xl font-bold">Couldn’t load your report</h1>
        <p className="mt-2 text-slate-600">{error}</p>
        <button type="button" onClick={() => loadReport(new AbortController().signal)} className="mt-5 rounded-xl bg-teal-800 px-4 py-2 font-semibold text-white">Try again</button>
      </main>
    )
  }

  if (!report) return null

  return (
    <main className="mx-auto w-full max-w-5xl space-y-5 px-3 py-5 text-slate-900 sm:px-6 sm:py-8">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">TalkReady</p>
          <h1 className="text-2xl font-bold sm:text-3xl">Session report</h1>
          <p className="mt-1 text-sm text-slate-600">{report.noteSetTitle || report.topic || 'Interview practice session'}</p>
        </div>
        <button type="button" onClick={() => window.print()} className="report-no-print min-h-10 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold hover:bg-slate-50">
          Download / print
        </button>
      </header>
      {offlineCopy && <p className="w-fit rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-950" role="status">Offline copy</p>}
      {cacheWarning && <p className="report-no-print rounded-lg bg-amber-50 p-2 text-xs text-amber-900" role="status">{cacheWarning}</p>}

      <section className="report-print-card rounded-2xl bg-slate-900 p-5 text-white sm:p-7">
        <p className="text-sm font-medium text-slate-300">Overall score</p>
        <p className="mt-1 text-5xl font-bold tabular-nums">{valueLabel(overallScore)}</p>
        {report.completedAt && <p className="mt-2 text-sm text-slate-300">{new Date(report.completedAt).toLocaleString()}</p>}
      </section>

      <ScoreBreakdown
        contentScore={report.contentScore ?? report.scoreBreakdown?.contentScore}
        deliveryScore={report.deliveryScore ?? report.scoreBreakdown?.deliveryScore}
        contentWeight={contentWeight}
        deliveryWeight={deliveryWeight}
      />

      <section className="space-y-3">
        <h2 className="text-xl font-bold">Question-by-question coaching</h2>
        {answers.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600">No answers were included in this report.</div>
        ) : answers.map((item, index) => {
          const coaching = item.coaching || {}
          const transcript = answerTranscript(item)
          const missedKeywords = coaching.missedKeywords || item.missedKeywords || []
          const tips = coaching.tips || item.coachingTips || []
          const starFeedback = coaching.starFeedback || item.starFeedback
          const fillerCount = item.fillerCount ?? item.fillerMap?.count

          return (
            <details key={questionId(item) || index} className="report-print-card overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <summary className="cursor-pointer list-none p-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-700 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">Question {index + 1}</p>
                    <h3 className="mt-1 font-semibold text-slate-900">{questionText(item)}</h3>
                  </div>
                  <WpmGauge value={item.wpm} />
                </div>
              </summary>
              <div className="space-y-4 border-t border-slate-100 p-4 sm:p-5">
                <div>
                  <h4 className="mb-1 text-sm font-bold">Your transcript</h4>
                  <p className="whitespace-pre-wrap text-sm leading-6 text-slate-700">
                    <FillerHighlighter text={transcript} />
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <div className="rounded-xl bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">Filler count</p>
                    <p className="mt-1 font-bold tabular-nums">{valueLabel(fillerCount)}</p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">Long pauses</p>
                    <p className="mt-1 font-bold tabular-nums">{valueLabel(item.longPauseCount ?? item.longPauses)}</p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">Final score</p>
                    <p className="mt-1 font-bold tabular-nums">{valueLabel(item.finalScore)}</p>
                  </div>
                </div>

                {missedKeywords.length > 0 && (
                  <div>
                    <h4 className="mb-2 text-sm font-bold">Missed keywords</h4>
                    <div className="flex flex-wrap gap-2">
                      {missedKeywords.map((keyword) => (
                        <span key={keyword} className="rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-950">{keyword}</span>
                      ))}
                    </div>
                  </div>
                )}

                {starFeedback && (
                  <div className="rounded-xl border border-blue-100 bg-blue-50 p-3">
                    <h4 className="mb-2 text-sm font-bold text-blue-950">STAR / structure feedback</h4>
                    {typeof starFeedback === 'string'
                      ? <p className="text-sm text-blue-900">{starFeedback}</p>
                      : <dl className="grid gap-2 text-sm sm:grid-cols-2">{Object.entries(starFeedback).map(([label, value]) => (
                        <div key={label}><dt className="font-semibold capitalize text-blue-950">{label}</dt><dd className="text-blue-900">{String(value)}</dd></div>
                      ))}</dl>}
                  </div>
                )}

                {tips.length > 0 && (
                  <div>
                    <h4 className="mb-2 text-sm font-bold">Coaching tips</h4>
                    <ul className="list-inside list-disc space-y-1 text-sm text-slate-700">
                      {tips.map((tip, tipIndex) => <li key={`${tipIndex}-${tip}`}>{tip}</li>)}
                    </ul>
                  </div>
                )}

                <SayItBetterCard
                  answer={transcript}
                  improvedAnswer={item.sayItBetter || coaching.sayItBetter}
                  onRetry={() => {
                    setRetryResult(null)
                    setRetryQuestion(item)
                  }}
                />
              </div>
            </details>
          )
        })}
      </section>

      {retryResult && (
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 sm:p-5" role="status">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-emerald-950">Retry scored</h2>
              <p className="mt-1 text-sm text-emerald-900">Your latest attempt has been compared with the previous one.</p>
            </div>
            <button type="button" onClick={() => setRetryResult(null)} className="report-no-print rounded-lg px-2 py-1 text-xl text-slate-500" aria-label="Dismiss retry result">×</button>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-3">
            <DeltaValue label="Final" value={retryResult.delta?.finalScore} />
            <DeltaValue label="Content" value={retryResult.delta?.contentScore} />
            <DeltaValue label="Delivery" value={retryResult.delta?.deliveryScore} />
          </div>
        </section>
      )}

      {retryQuestion && (
        <RetryDialog
          sessionId={routeId}
          question={retryQuestion}
          onClose={() => setRetryQuestion(null)}
          onResult={(result) => {
            setRetryQuestion(null)
            setRetryResult(result)
          }}
        />
      )}
    </main>
  )
}
