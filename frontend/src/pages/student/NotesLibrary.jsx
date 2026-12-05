import { useCallback, useEffect, useMemo, useState } from 'react'
import axiosClient from '../../api/axiosClient'

function getErrorMessage(reason) {
  return reason?.code === 'EMPTY_DOCUMENT'
    ? 'We could not find readable text in that document.'
    : reason?.message || 'The request could not be completed. Please try again.'
}

function getNoteRows(result) {
  const rows = result?.noteSets || result || []
  return rows.map((note) => ({ ...note, id: note.id || note._id }))
}

export default function NotesLibrary() {
  const [notes, setNotes] = useState([])
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [category, setCategory] = useState('Other')
  const [file, setFile] = useState(null)
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [selectedNote, setSelectedNote] = useState(null)
  const [editingId, setEditingId] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [deletingId, setDeletingId] = useState('')

  const loadNotes = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    try {
      const result = await axiosClient.get('/notes')
      setNotes(getNoteRows(result))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    axiosClient.get('/notes')
      .then((result) => {
        if (!cancelled) setNotes(getNoteRows(result))
      })
      .catch((reason) => {
        if (!cancelled) setError(getErrorMessage(reason))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [])

  const categories = useMemo(
    () => [...new Set(notes.map((note) => note.category || 'Other'))].sort(),
    [notes],
  )
  const visibleNotes = useMemo(() => {
    const query = search.trim().toLowerCase()
    return notes.filter((note) => {
      const matchesCategory =
        !categoryFilter || (note.category || 'Other') === categoryFilter
      const matchesSearch =
        !query ||
        [note.title, note.category, ...(note.topics || [])]
          .filter(Boolean)
          .some((value) => value.toLowerCase().includes(query))
      return matchesCategory && matchesSearch
    })
  }, [categoryFilter, notes, search])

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
    setFeedback('')
    setFile(selected)
  }

  function clearEditor() {
    setTitle('')
    setText('')
    setCategory('Other')
    setEditingId('')
  }

  async function uploadFile() {
    if (!file || saving) return
    const form = new FormData()
    form.append('file', file)
    form.append('category', category.trim() || 'Other')
    setSaving(true)
    setError('')
    setFeedback('')
    try {
      const result = await axiosClient.post('/notes/upload', form)
      setFeedback(`We found ${result.topicCount} topics and ${result.questionCount} possible questions.`)
      setFile(null)
      await loadNotes(true)
    } catch (reason) {
      setError(getErrorMessage(reason))
    } finally {
      setSaving(false)
    }
  }

  async function saveText() {
    if (saving) return
    setSaving(true)
    setError('')
    setFeedback('')
    try {
      const payload = { title, text, category }
      const result = editingId
        ? await axiosClient.put(`/notes/${editingId}`, payload)
        : await axiosClient.post('/notes/upload', payload)
      setFeedback(`Saved "${result.noteSet?.title || title}" with ${result.topicCount} topics and ${result.questionCount} possible questions.`)
      clearEditor()
      await loadNotes(true)
    } catch (reason) {
      setError(getErrorMessage(reason))
    } finally {
      setSaving(false)
    }
  }

  async function viewNote(note) {
    setError('')
    try {
      const result = await axiosClient.get(`/notes/${note.id}`)
      setSelectedNote({
        ...(result.noteSet || note),
        id: note.id,
        topics: result.topics || result.noteSet?.topics || [],
        content: result.noteSet?.content || '',
      })
    } catch (reason) {
      setError(getErrorMessage(reason))
    }
  }

  async function editNote(note) {
    setError('')
    try {
      const result = await axiosClient.get(`/notes/${note.id}`)
      const savedNote = result.noteSet || note
      setTitle(savedNote.title || '')
      setText(savedNote.content || '')
      setCategory(savedNote.category || 'Other')
      setEditingId(note.id)
      setSelectedNote(null)
      setFeedback(`Editing "${savedNote.title}".`)
    } catch (reason) {
      setError(getErrorMessage(reason))
    }
  }

  async function removeNote(note) {
    if (!window.confirm(`Delete ${note.title}?`)) return
    setDeletingId(note.id)
    setError('')
    setFeedback('')
    try {
      await axiosClient.delete(`/notes/${note.id}`)
      setNotes((current) => current.filter((item) => item.id !== note.id))
      if (editingId === note.id) clearEditor()
      if (selectedNote?.id === note.id) setSelectedNote(null)
      setFeedback(`Deleted note set: ${note.title}.`)
    } catch (reason) {
      setError(getErrorMessage(reason))
    } finally {
      setDeletingId('')
    }
  }

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <header>
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary-700">Your study library</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">My notes</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
          Save your own study material or turn a supported file into interview topics.
        </p>
      </header>
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800">{error}</p>}
      {feedback && <p role="status" className="rounded-xl border border-teal-200 bg-teal-50 p-4 text-sm font-medium text-teal-900">{feedback}</p>}

      <section className="grid gap-5 xl:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-5">
            <p className="text-xs font-bold uppercase tracking-wider text-teal-700">Add material</p>
            <h2 className="mt-1 text-lg font-bold">Upload a study file</h2>
            <p className="mt-1 text-sm leading-5 text-slate-600">Markdown, text, or PDF · up to 5 MB</p>
          </div>
          <label htmlFor="note-category" className="mb-2 block text-sm font-semibold">Category</label>
          <input
            id="note-category"
            value={category}
            maxLength={80}
            onChange={(event) => setCategory(event.target.value)}
            className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-slate-950 shadow-sm focus:border-primary-500 focus:outline-none focus:ring-4 focus:ring-primary-100"
          />
          <label htmlFor="browse-files" className="mb-2 mt-4 block text-sm font-semibold">Browse files</label>
          <input
            id="browse-files"
            type="file"
            accept=".md,.txt,.pdf"
            onChange={selectFile}
            className="block min-h-12 w-full rounded-xl border border-slate-300 bg-slate-50 p-2 text-sm text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-primary-50 file:px-3 file:py-2 file:font-semibold file:text-primary-700"
          />
          {file && <p className="mt-2 truncate text-sm text-slate-600">Selected: {file.name}</p>}
          <button
            type="button"
            disabled={!file || saving}
            onClick={uploadFile}
            className="mt-4 min-h-11 rounded-xl bg-gradient-to-r from-primary-700 to-primary-600 px-4 py-2 font-bold text-white shadow-md shadow-primary-700/15 transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? 'Processing...' : 'Upload and process'}
          </button>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-5">
            <p className="text-xs font-bold uppercase tracking-wider text-primary-700">{editingId ? 'Update your material' : 'Quick capture'}</p>
            <h2 className="mt-1 text-lg font-bold">{editingId ? 'Edit saved notes' : 'Write or paste notes'}</h2>
            <p className="mt-1 text-sm leading-5 text-slate-600">Your saved notes stay in your account.</p>
          </div>
          <label htmlFor="note-title" className="mb-2 block text-sm font-semibold">Title</label>
          <input
            id="note-title"
            value={title}
            maxLength={200}
            onChange={(event) => setTitle(event.target.value)}
            className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-slate-950 shadow-sm focus:border-primary-500 focus:outline-none focus:ring-4 focus:ring-primary-100"
          />
          <label htmlFor="note-text" className="mb-2 mt-4 block text-sm font-semibold">Note text</label>
          <textarea
            id="note-text"
            value={text}
            onChange={(event) => setText(event.target.value)}
            className="min-h-36 w-full resize-y rounded-xl border border-slate-300 bg-white p-4 text-slate-950 shadow-sm focus:border-primary-500 focus:outline-none focus:ring-4 focus:ring-primary-100"
          />
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={saving || !title.trim() || !text.trim()}
              onClick={saveText}
              className="min-h-11 rounded-xl bg-gradient-to-r from-primary-700 to-teal-500 px-4 py-2 font-bold text-white shadow-md shadow-primary-700/15 transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? 'Saving...' : editingId ? 'Save changes' : 'Save pasted notes'}
            </button>
            {editingId && (
              <button
                type="button"
                disabled={saving}
                onClick={clearEditor}
                className="min-h-11 rounded-xl border border-slate-300 px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel edit
              </button>
            )}
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-primary-700">Private to your account</p>
            <h2 className="mt-1 text-xl font-bold">Saved collections</h2>
            <p className="mt-1 text-sm text-slate-600">{notes.length} {notes.length === 1 ? 'collection' : 'collections'}</p>
          </div>
          <div className="grid gap-2 sm:grid-cols-[minmax(14rem,1fr)_auto]">
            <label>
              <span className="sr-only">Search notes</span>
              <input
                aria-label="Search notes"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search title, category, or topic"
                className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-4 text-slate-950 placeholder:text-slate-500 focus:border-primary-500 focus:outline-none focus:ring-4 focus:ring-primary-100"
              />
            </label>
            <label>
              <span className="sr-only">Filter by category</span>
              <select
                aria-label="Filter by category"
                value={categoryFilter}
                onChange={(event) => setCategoryFilter(event.target.value)}
                className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-4 text-slate-950 focus:border-primary-500 focus:outline-none focus:ring-4 focus:ring-primary-100"
              >
                <option value="">All categories</option>
                {categories.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </label>
          </div>
        </div>

        {loading && <p role="status" className="mt-5 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Loading notes...</p>}
        {!loading && visibleNotes.length === 0 && (
          <div className="mt-5 rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-5 py-8 text-center">
            <span aria-hidden="true" className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-primary-50 text-lg font-bold text-primary-700">N</span>
            <p className="mt-3 font-semibold text-slate-950">{notes.length ? 'No matching collections' : 'Your notebook is ready'}</p>
            <p className="mx-auto mt-1 max-w-md text-sm leading-6 text-slate-600">
              {notes.length
                ? 'Try another search or category filter.'
                : 'Upload a study file or save your first set of notes to start building your library.'}
            </p>
          </div>
        )}
        <ul className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visibleNotes.map((note) => (
            <li key={note.id} className="flex flex-col rounded-2xl border border-slate-200 bg-slate-50 p-4 transition hover:border-primary-300 hover:bg-white hover:shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <span className="inline-flex rounded-full bg-primary-50 px-2.5 py-1 text-xs font-bold text-primary-700">{note.category || 'Other'}</span>
                  <h3 className="mt-3 break-words font-bold text-slate-950">{note.title}</h3>
                </div>
                <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white text-sm font-bold text-teal-700 shadow-sm">N</span>
              </div>
              <p className="mt-2 text-sm text-slate-600">{note.topicCount || 0} topics · {note.questionCount || 0} questions</p>
              <div className="mt-auto flex flex-wrap gap-2 pt-4">
                <button
                  type="button"
                  onClick={() => viewNote(note)}
                  className="min-h-10 rounded-lg bg-primary-50 px-3 py-2 text-sm font-semibold text-primary-700 hover:bg-primary-100"
                >
                  Preview topics
                </button>
                {note.source === 'user' && (
                  <>
                    <button
                      type="button"
                      onClick={() => editNote(note)}
                      className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={deletingId === note.id}
                      onClick={() => removeNote(note)}
                      className="min-h-10 rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-800 hover:bg-red-50 disabled:opacity-50"
                    >
                      {deletingId === note.id ? 'Deleting...' : 'Delete'}
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>

      {selectedNote && (
        <section aria-label={`Note: ${selectedNote.title}`} className="rounded-2xl border border-primary-300 bg-white p-5 shadow-card sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-primary-700">{selectedNote.category || 'Other'}</p>
              <h2 className="mt-1 text-xl font-bold">{selectedNote.title}</h2>
            </div>
            <button
              type="button"
              onClick={() => setSelectedNote(null)}
              className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Close preview
            </button>
          </div>
          <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(14rem,0.65fr)_minmax(0,1.35fr)]">
            <div>
              <h3 className="font-semibold">Topics</h3>
              {selectedNote.topics.length
                ? <ul className="mt-2 space-y-2">{selectedNote.topics.map((topic) => <li key={topic} className="rounded-lg bg-slate-50 px-3 py-2 text-sm">{topic}</li>)}</ul>
                : <p className="mt-2 text-sm text-slate-600">No topics have been extracted.</p>}
            </div>
            <div>
              <h3 className="font-semibold">Note content</h3>
              <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded-xl bg-slate-50 p-4 font-sans text-sm leading-6 text-slate-700">{selectedNote.content || 'No saved text is available for this note.'}</pre>
            </div>
          </div>
        </section>
      )}
    </main>
  )
}
