import { useState } from 'react'
import axiosClient from '../../api/axiosClient'

export default function AdminContent() {
  const [modelSha, setModelSha] = useState('')
  const [modelFile, setModelFile] = useState(null)
  const [noteFiles, setNoteFiles] = useState([])
  const [message, setMessage] = useState('')
  const uploadNotes = async (event) => {
    event.preventDefault()
    if (!noteFiles.length) {
      setMessage('Choose at least one prebuilt notes file.')
      return
    }
    const form = new FormData()
    for (const file of noteFiles) {
      form.append('files', file)
    }
    try {
      await axiosClient.post('/admin/notes-pack', form)
      setMessage('Prebuilt notes uploaded.')
    } catch (reason) {
      setMessage(reason.message || 'Notes upload failed.')
    }
  }
  const uploadModel = async (event) => {
    event.preventDefault()
    if (!modelFile || !modelSha) {
      setMessage('Choose a model pack and enter its SHA-256.')
      return
    }
    const form = new FormData()
    form.append('file', modelFile)
    form.append('sha256', modelSha)
    try {
      await axiosClient.post('/admin/model-pack', form)
      setMessage('Model pack uploaded and verified.')
    } catch (reason) {
      setMessage(reason.message || 'Model pack upload failed.')
    }
  }
  return (
    <main className="mx-auto max-w-5xl px-6 py-8">
      <h1 className="text-3xl font-bold text-slate-950">Manage content</h1>
      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <form onSubmit={uploadNotes} className="rounded-card border border-slate-200 bg-white p-5">
          <h2 className="text-xl font-bold">Prebuilt notes</h2>
          <p className="mt-2 text-sm text-slate-600">Upload .md, .txt, or .pdf note packs for all students.</p>
          <label className="mt-4 block text-sm font-semibold" htmlFor="notes-pack">Files</label>
          <input id="notes-pack" type="file" multiple accept=".md,.txt,.pdf" onChange={(event) => setNoteFiles(Array.from(event.target.files || []))} className="mt-2 block w-full" />
          <button type="submit" className="mt-4 rounded-lg bg-primary-700 px-4 py-2 font-semibold text-white">Upload notes pack</button>
        </form>
        <form onSubmit={uploadModel} className="rounded-card border border-slate-200 bg-white p-5">
          <h2 className="text-xl font-bold">Model pack</h2>
          <label className="mt-4 block text-sm font-semibold" htmlFor="model-file">Model file</label>
          <input id="model-file" type="file" onChange={(event) => setModelFile(event.target.files?.[0] || null)} className="mt-2 block w-full" />
          <label className="mt-4 block text-sm font-semibold" htmlFor="model-sha">SHA-256</label>
          <input id="model-sha" value={modelSha} onChange={(event) => setModelSha(event.target.value)} className="mt-2 w-full rounded-lg border border-slate-300 p-2 font-mono" />
          <button type="submit" className="mt-4 rounded-lg bg-primary-700 px-4 py-2 font-semibold text-white">Upload model pack</button>
          {message && <p role="status" className="mt-3 text-sm">{message}</p>}
        </form>
      </div>
    </main>
  )
}
