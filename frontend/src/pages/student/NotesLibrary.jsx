import { useEffect, useState } from 'react'
import axiosClient from '../../api/axiosClient'

export default function NotesLibrary() {
  const [notes, setNotes] = useState([])
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [file, setFile] = useState(null)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [preview, setPreview] = useState({})

  async function load() {
    const result = await axiosClient.get('/notes')
    const rows = result?.noteSets || result || []
    setNotes(rows.map((note) => ({ ...note, id: note.id || note._id })))
  }
  useEffect(() => { load().catch(() => setNotes([])) }, [])

  function selectFile(event) {
    const selected = event.target.files?.[0]
    if (!selected) return
    if (!/\.(md|txt|pdf)$/i.test(selected.name) || selected.size > 5 * 1024 * 1024) {
      setError('Choose a .md, .txt, or .pdf file that is 5 MB or smaller.')
      setFile(null)
      event.target.value = ''
      return
    }
    setError('')
    setFile(selected)
  }

  async function uploadFile() {
    if (!file) return
    const form = new FormData()
    form.append('file', file)
    try {
      const result = await axiosClient.post('/notes/upload', form, {
        onUploadProgress: () => {},
      })
      setFeedback(`We found ${result.topicCount} topics and ${result.questionCount} possible questions.`)
      setFile(null)
      await load()
    } catch (reason) {
      setError(reason.code === 'EMPTY_DOCUMENT'
        ? 'We could not find readable text in that document.'
        : reason.message)
    }
  }

  async function saveText() {
    try {
      const result = await axiosClient.post('/notes/upload', { title, text })
      setFeedback(`We found ${result.topicCount} topics and ${result.questionCount} possible questions.`)
      await load()
    } catch (reason) {
      setError(reason.code === 'EMPTY_DOCUMENT'
        ? 'We could not find readable text in that document.'
        : reason.message)
    }
  }

  async function previewTopics(note) {
    const result = await axiosClient.get(`/notes/${note.id}`)
    setPreview((current) => ({ ...current, [note.id]: result.topics || [] }))
  }

  async function removeNote(note) {
    if (!window.confirm(`Delete ${note.title}?`)) return
    await axiosClient.delete(`/notes/${note.id}`)
    setNotes((current) => current.filter((item) =>
      (item.id || item._id) !== (note.id || note._id) &&
      item.title !== note.title
    ))
    setFeedback(`Deleted note set: ${note.title}.`)
  }

  return (
    <main className="mx-auto max-w-7xl px-6 py-8">
      <h1 className="text-3xl font-bold text-slate-950">Notes library</h1>
      {error && <p role="alert" className="mt-3">{error}</p>}
      {feedback && <p role="status" className="mt-3">{feedback}</p>}
      <div className="mt-4">
        <label htmlFor="browse-files">Browse files</label>
        <input id="browse-files" type="file" accept=".md,.txt,.pdf" onChange={selectFile} className="mt-2 block w-full rounded-xl border border-slate-300 p-3" />
        <button type="button" disabled={!file} onClick={uploadFile} className="mt-3 rounded-xl bg-gradient-to-r from-primary-700 to-primary-600 px-4 py-2 font-bold text-white shadow-md disabled:opacity-50">Upload and process</button>
      </div>
      <div className="mt-4">
        <label htmlFor="note-title">Title</label>
        <input id="note-title" value={title} onChange={(event) => setTitle(event.target.value)} className="mt-2 block w-full rounded-xl border border-slate-300 p-3" />
        <label htmlFor="note-text">Note text</label>
        <textarea id="note-text" value={text} onChange={(event) => setText(event.target.value)} className="mt-2 block min-h-32 w-full rounded-xl border border-slate-300 p-3" />
        <button type="button" onClick={saveText} className="mt-3 rounded-xl bg-gradient-to-r from-primary-700 to-teal-500 px-4 py-2 font-bold text-white shadow-md">Save pasted notes</button>
      </div>
      <h2 className="mt-6 text-xl">My notes</h2>
      <ul>
        {notes.map((note) => (
          <li key={note.id}>
            <h3>{note.title}</h3>
            <button type="button" onClick={() => previewTopics(note)}>Preview topics</button>
            {note.source === 'user' && <button type="button" onClick={() => removeNote(note)}>Delete</button>}
            {(preview[note.id] || []).map((topic) => <p key={topic}>{topic}</p>)}
          </li>
        ))}
      </ul>
    </main>
  )
}
