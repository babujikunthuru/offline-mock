import { useRef, useState } from 'react'
import { uploadAdminFile } from '../../api/adminClient'

const ACCEPTED_EXTENSIONS = new Set(['md', 'txt', 'pdf'])

function extension(fileName) {
  return fileName.split('.').pop()?.toLowerCase() || ''
}

export default function NotesUploader() {
  const [items, setItems] = useState([])
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef(null)

  const updateItem = (key, changes) => {
    setItems((current) => current.map((item) => item.key === key ? { ...item, ...changes } : item))
  }

  const uploadFiles = async (files) => {
    const accepted = Array.from(files).filter((file) => ACCEPTED_EXTENSIONS.has(extension(file.name)))
    const rejected = Array.from(files).filter((file) => !ACCEPTED_EXTENSIONS.has(extension(file.name)))
    const queued = accepted.map((file, index) => ({
      file,
      key: `${file.name}-${file.lastModified}-${Date.now()}-${index}`,
      status: 'queued',
      progress: 0,
      message: '',
    }))

    if (rejected.length) {
      setItems((current) => [
        ...current,
        ...rejected.map((file, index) => ({
          file,
          key: `rejected-${file.name}-${Date.now()}-${index}`,
          status: 'error',
          progress: 0,
          message: 'Unsupported file. Choose .md, .txt, or .pdf.',
        })),
      ])
    }

    setItems((current) => [...current, ...queued])
    for (const item of queued) {
      updateItem(item.key, { status: 'uploading' })
      const formData = new FormData()
      formData.append('file', item.file)
      try {
        const result = await uploadAdminFile('/api/admin/notes-pack', formData, (progress) => {
          updateItem(item.key, { progress })
        })
        updateItem(item.key, {
          status: 'success',
          progress: 100,
          message: result?.message || 'Pack uploaded successfully.',
        })
      } catch (error) {
        updateItem(item.key, { status: 'error', message: error.message })
      }
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <h2 className="text-lg font-bold">Prebuilt notes packs</h2>
      <p className="mt-1 text-sm text-slate-600">Upload one or more .md, .txt, or .pdf files as shared content.</p>
      <div
        onDragOver={(event) => {
          event.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          uploadFiles(event.dataTransfer.files)
        }}
        className={`mt-4 rounded-2xl border-2 border-dashed p-6 text-center ${dragging ? 'border-teal-700 bg-teal-50' : 'border-slate-300'}`}
      >
        <p className="text-sm font-semibold">Drop files here</p>
        <button type="button" onClick={() => inputRef.current?.click()} className="mt-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white">
          Choose files
        </button>
        <input ref={inputRef} type="file" accept=".md,.txt,.pdf" multiple className="sr-only" onChange={(event) => {
          uploadFiles(event.target.files)
          event.target.value = ''
        }} />
      </div>
      {items.length > 0 && (
        <ul className="mt-4 space-y-2" aria-live="polite">
          {items.map((item) => (
            <li key={item.key} className="rounded-xl bg-slate-50 p-3">
              <div className="flex flex-wrap justify-between gap-2 text-sm">
                <span className="font-medium">{item.file.name}</span>
                <span className={item.status === 'error' ? 'text-red-800' : item.status === 'success' ? 'text-emerald-800' : 'text-slate-600'}>
                  {item.status === 'uploading' ? `Uploading ${item.progress}%` : item.status}
                </span>
              </div>
              {item.status === 'uploading' && <div className="mt-2 h-1.5 rounded-full bg-slate-200"><div className="h-full rounded-full bg-teal-700" style={{ width: `${item.progress}%` }} /></div>}
              {item.message && <p className={`mt-1 text-xs ${item.status === 'error' ? 'text-red-800' : 'text-slate-600'}`}>{item.message}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
