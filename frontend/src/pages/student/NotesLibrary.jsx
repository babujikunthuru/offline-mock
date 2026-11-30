import { useCallback, useEffect, useRef, useState } from 'react'
import axiosClient from '../../api/axiosClient'
import { useAuth } from '../../context/AuthContext'
import { extractNoteSets, getNoteCounts, getNoteId, getNoteTitle } from '../../utils/notes'

const MAX_FILE_SIZE = 5 * 1024 * 1024
const ALLOWED_EXTENSIONS = ['.md', '.txt', '.pdf']

function getErrorMessage(error) {
  if (error?.code === 'UNSUPPORTED_FILE') {
    return 'Choose a Markdown (.md), text (.txt), or PDF (.pdf) file no larger than 5 MB.'
  }
  if (error?.code === 'EMPTY_DOCUMENT') {
    return 'We could not find readable text in that document. Try another file or paste the text instead.'
  }
  return error?.message || 'Something went wrong. Please try again.'
}

function validateFile(file) {
  const extension = file?.name?.slice(file.name.lastIndexOf('.')).toLowerCase()
  if (!file || !ALLOWED_EXTENSIONS.includes(extension) || file.size > MAX_FILE_SIZE) {
    return 'Choose a .md, .txt, or .pdf file that is 5 MB or smaller.'
  }
  return ''
}

function getTopics(payload) {
  if (Array.isArray(payload?.topics)) return payload.topics
  if (Array.isArray(payload?.topicList)) return payload.topicList
  if (Array.isArray(payload?.noteSet?.topics)) return payload.noteSet.topics
  return []
}

function getTopicLabel(topic) {
  if (typeof topic === 'string') return topic
  return topic?.title || topic?.name || topic?.topic || 'Untitled topic'
}

function isOwnedNote(note, user) {
  if (note?.source !== 'user') return false
  const ownerId = note.ownerId?._id ?? note.ownerId
  const userId = user?.id ?? user?._id
  return !ownerId || !userId || String(ownerId) === String(userId)
}

export default function NotesLibrary() {
  const { user } = useAuth()
  const fileInputRef = useRef(null)
  const [notes, setNotes] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [selectedFile, setSelectedFile] = useState(null)
  const [fileError, setFileError] = useState('')
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(null)
  const [uploadError, setUploadError] = useState('')
  const [uploadResult, setUploadResult] = useState(null)
  const [preview, setPreview] = useState(null)
  const [previewLoading, setPreviewLoading] = useState('')
  const [deletingId, setDeletingId] = useState('')
  const [actionMessage, setActionMessage] = useState('')

  const loadNotes = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      const payload = await axiosClient.get('/notes')
      setNotes(extractNoteSets(payload))
    } catch (error) {
      setLoadError(getErrorMessage(error))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadNotes()
  }, [loadNotes])

  const chooseFile = (file) => {
    setSelectedFile(file || null)
    setFileError(file ? validateFile(file) : '')
    setUploadError('')
    setUploadResult(null)
    setActionMessage('')
  }

  const submitFile = async (event) => {
    event.preventDefault()
    const validationMessage = validateFile(selectedFile)
    if (validationMessage) {
      setFileError(validationMessage)
      return
    }

    setUploading(true)
    setUploadError('')
    setUploadResult(null)
    setUploadProgress(0)
    setActionMessage('')
    const formData = new FormData()
    formData.append('file', selectedFile)

    try {
      const result = await axiosClient.post('/notes/upload', formData, {
        onUploadProgress: (progressEvent) => {
          if (progressEvent.total) {
            setUploadProgress(Math.min(100, Math.round((progressEvent.loaded / progressEvent.total) * 100)))
          }
        },
      })
      setUploadProgress(100)
      setUploadResult({
        topicCount: result?.topicCount ?? result?.noteSet?.topicCount ?? 0,
        questionCount: result?.questionCount ?? result?.noteSet?.questionCount ?? 0,
      })
      setSelectedFile(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
      await loadNotes()
    } catch (error) {
      setUploadError(getErrorMessage(error))
    } finally {
      setUploading(false)
    }
  }

  const submitText = async (event) => {
    event.preventDefault()
    if (!title.trim() || !text.trim()) {
      setUploadError('Enter a title and paste some notes before uploading.')
      return
    }
    setUploading(true)
    setUploadError('')
    setUploadResult(null)
    setUploadProgress(null)
    setActionMessage('')
    try {
      const result = await axiosClient.post('/notes/upload', { title: title.trim(), text: text.trim() })
      setUploadResult({
        topicCount: result?.topicCount ?? result?.noteSet?.topicCount ?? 0,
        questionCount: result?.questionCount ?? result?.noteSet?.questionCount ?? 0,
      })
      setTitle('')
      setText('')
      await loadNotes()
    } catch (error) {
      setUploadError(getErrorMessage(error))
    } finally {
      setUploading(false)
    }
  }

  const previewNote = async (note) => {
    const id = getNoteId(note)
    if (!id) return
    setPreviewLoading(id)
    setActionMessage('')
    try {
      const detail = await axiosClient.get(`/notes/${encodeURIComponent(id)}`)
      setPreview({ title: getNoteTitle(note), topics: getTopics(detail) })
    } catch (error) {
      setActionMessage(`Could not load this note preview: ${getErrorMessage(error)}`)
    } finally {
      setPreviewLoading('')
    }
  }

  const deleteNote = async (note) => {
    const id = getNoteId(note)
    if (!id || !isOwnedNote(note, user)) return
    if (!window.confirm(`Delete "${getNoteTitle(note)}"? This cannot be undone.`)) return

    setDeletingId(id)
    setActionMessage('')
    try {
      await axiosClient.delete(`/notes/${encodeURIComponent(id)}`)
      setNotes((current) => current.filter((item) => getNoteId(item) !== id))
      setPreview((current) => current?.title === getNoteTitle(note) ? null : current)
      setActionMessage(`Deleted note set: ${getNoteTitle(note)}.`)
    } catch (error) {
      setActionMessage(`Could not delete this note: ${getErrorMessage(error)}`)
    } finally {
      setDeletingId('')
    }
  }

  const handleDrop = (event) => {
    event.preventDefault()
    chooseFile(event.dataTransfer.files?.[0])
  }

  const renderNote = (note) => {
    const id = getNoteId(note)
    const counts = getNoteCounts(note)
    const owned = isOwnedNote(note, user)
    return (
      <li key={id || getNoteTitle(note)} className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-semibold text-slate-950">{getNoteTitle(note)}</h3>
            <p className="mt-1 text-sm text-slate-700">
              {counts.topics} topics · {counts.questions} possible questions
              <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs">{owned ? 'My notes' : 'Prebuilt'}</span>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={!id || previewLoading === id} onClick={() => previewNote(note)} className="min-h-10 rounded-lg border border-slate-500 px-3 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-100 disabled:opacity-60">
              {previewLoading === id ? 'Loading…' : 'Preview topics'}
            </button>
            {owned && <button type="button" disabled={!id || deletingId === id} onClick={() => deleteNote(note)} className="min-h-10 rounded-lg border border-red-800 px-3 py-2 text-sm font-semibold text-red-900 hover:bg-red-50 disabled:opacity-60">{deletingId === id ? 'Deleting…' : 'Delete'}</button>}
          </div>
        </div>
      </li>
    )
  }

  const ownNotes = notes.filter((note) => note.source === 'user')
  const prebuiltNotes = notes.filter((note) => note.source === 'prebuilt')

  return (
    <main id="main-content" className="mx-auto w-full max-w-5xl space-y-6 px-3 py-5 text-slate-900 sm:px-6 sm:py-8">
      <header>
        <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">Student library</p>
        <h1 className="mt-1 text-2xl font-bold sm:text-3xl">Notes library</h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-700">Add study notes to create interview questions. Uploads are processed by TalkReady to build your note set.</p>
      </header>

      <section className="grid gap-5 lg:grid-cols-2" aria-label="Add notes">
        <form onSubmit={submitText} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <h2 className="text-lg font-bold">Paste notes</h2>
          <div>
            <label htmlFor="note-title" className="mb-1 block text-sm font-semibold">Title</label>
            <input id="note-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} className="min-h-11 w-full rounded-lg border border-slate-400 px-3 py-2" required />
          </div>
          <div>
            <label htmlFor="note-text" className="mb-1 block text-sm font-semibold">Note text</label>
            <textarea id="note-text" value={text} onChange={(event) => setText(event.target.value)} rows={7} className="w-full rounded-lg border border-slate-400 px-3 py-2" required />
          </div>
          <button type="submit" disabled={uploading} className="min-h-11 rounded-lg bg-teal-900 px-4 py-2 font-semibold text-white hover:bg-teal-950 disabled:cursor-not-allowed disabled:opacity-60">{uploading ? 'Processing…' : 'Save pasted notes'}</button>
        </form>

        <form onSubmit={submitFile} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <h2 className="text-lg font-bold">Upload a file</h2>
          <div onDragOver={(event) => event.preventDefault()} onDrop={handleDrop} className="rounded-xl border-2 border-dashed border-slate-400 bg-slate-50 p-5 text-center">
            <p className="text-sm text-slate-800">Drag a .md, .txt, or .pdf file here</p>
            <p className="my-2 text-xs text-slate-700">Maximum file size: 5 MB</p>
            <input ref={fileInputRef} id="notes-file" type="file" accept=".md,.txt,.pdf" className="sr-only" onChange={(event) => chooseFile(event.target.files?.[0])} />
            <label htmlFor="notes-file" className="inline-flex min-h-10 cursor-pointer items-center rounded-lg border border-slate-500 bg-white px-3 py-2 text-sm font-semibold hover:bg-slate-100">Browse files</label>
            {selectedFile && <p className="mt-3 break-all text-sm font-medium">{selectedFile.name} · {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB</p>}
          </div>
          {fileError && <p className="text-sm text-red-800" role="alert">{fileError}</p>}
          {uploadProgress !== null && <div><label htmlFor="upload-progress" className="mb-1 block text-sm">Upload progress: {uploadProgress}%</label><progress id="upload-progress" className="w-full" max="100" value={uploadProgress} /></div>}
          <button type="submit" disabled={uploading || !selectedFile || Boolean(fileError)} className="min-h-11 rounded-lg bg-teal-900 px-4 py-2 font-semibold text-white hover:bg-teal-950 disabled:cursor-not-allowed disabled:opacity-60">{uploading ? 'Uploading…' : 'Upload and process'}</button>
        </form>
      </section>

      {uploadError && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-900" role="alert">{uploadError}</p>}
      {uploadResult && <p className="rounded-lg bg-emerald-50 p-3 text-sm font-medium text-emerald-950" role="status">We found {uploadResult.topicCount} topics and {uploadResult.questionCount} possible questions.</p>}
      {actionMessage && <p className="rounded-lg bg-slate-100 p-3 text-sm text-slate-900" role="status">{actionMessage}</p>}

      {preview && (
        <section className="rounded-2xl border border-teal-300 bg-teal-50 p-4" aria-label={`Topics in ${preview.title}`}>
          <div className="flex items-start justify-between gap-3">
            <div><h2 className="text-lg font-bold">{preview.title}: topics</h2><p className="mt-1 text-sm text-slate-700">Topics returned by your note set.</p></div>
            <button type="button" onClick={() => setPreview(null)} className="min-h-10 rounded-lg border border-slate-500 bg-white px-3 py-2 text-sm font-semibold">Close preview</button>
          </div>
          {preview.topics.length ? <ul className="mt-3 list-inside list-disc space-y-1 text-sm">{preview.topics.map((topic, index) => <li key={topic?.id || topic?._id || `${getTopicLabel(topic)}-${index}`}>{getTopicLabel(topic)}</li>)}</ul> : <p className="mt-3 text-sm text-slate-700">No topics were returned for this note set.</p>}
        </section>
      )}

      <section className="space-y-5">
        <div>
          <h2 className="text-xl font-bold">My notes</h2>
          {loading ? <p className="mt-2 text-sm text-slate-700" role="status">Loading your notes…</p> : loadError ? <p className="mt-2 text-sm text-red-800" role="alert">{loadError}</p> : ownNotes.length ? <ul className="mt-3 grid gap-3">{ownNotes.map(renderNote)}</ul> : <p className="mt-2 rounded-xl bg-slate-50 p-4 text-sm text-slate-700">You have not added any notes yet. Paste notes or upload a file to get started.</p>}
        </div>
        <div>
          <h2 className="text-xl font-bold">Prebuilt notes</h2>
          {loading ? <p className="mt-2 text-sm text-slate-700">Loading note packs…</p> : !loadError && (prebuiltNotes.length ? <ul className="mt-3 grid gap-3">{prebuiltNotes.map(renderNote)}</ul> : <p className="mt-2 rounded-xl bg-slate-50 p-4 text-sm text-slate-700">No prebuilt note packs are available.</p>)}
        </div>
      </section>
    </main>
  )
}
