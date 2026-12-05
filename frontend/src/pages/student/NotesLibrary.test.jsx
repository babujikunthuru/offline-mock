import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import axiosClient from '../../api/axiosClient'
import { useAuth } from '../../context/AuthContext'
import NotesLibrary from './NotesLibrary'

vi.mock('../../api/axiosClient', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}))
vi.mock('../../context/AuthContext', () => ({ useAuth: vi.fn() }))

function renderLibrary() {
  return render(<MemoryRouter><NotesLibrary /></MemoryRouter>)
}

describe('NotesLibrary', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuth.mockReturnValue({ user: { id: 'student-1' } })
    axiosClient.get.mockResolvedValue([])
    axiosClient.post.mockResolvedValue({})
    axiosClient.put.mockResolvedValue({})
    axiosClient.delete.mockResolvedValue({})
  })

  it('rejects unsupported and oversized files without sending them to the API', async () => {
    renderLibrary()
    const picker = screen.getByLabelText('Browse files')
    fireEvent.change(picker, { target: { files: [new File(['bad'], 'notes.exe')] } })

    expect(await screen.findByRole('alert')).toHaveTextContent('Choose a .md, .txt, or .pdf file that is 5 MB or smaller.')
    expect(screen.getByRole('button', { name: 'Upload and process' })).toBeDisabled()

    fireEvent.change(picker, {
      target: { files: [new File([new Uint8Array(5 * 1024 * 1024)], 'boundary.txt')] },
    })
    expect(screen.getByRole('button', { name: 'Upload and process' })).toBeEnabled()
    fireEvent.change(picker, {
      target: { files: [new File([new Uint8Array((5 * 1024 * 1024) + 1)], 'too-large.txt')] },
    })
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a .md, .txt, or .pdf file that is 5 MB or smaller.')
    expect(axiosClient.post).not.toHaveBeenCalled()
  })

  it('uploads supported files and shows the counts returned by the API', async () => {
    axiosClient.get.mockResolvedValueOnce([]).mockResolvedValueOnce([
      { id: 'user-pack', title: 'My notes', source: 'user', topicCount: 2, questionCount: 4 },
    ])
    axiosClient.post.mockResolvedValue({
      noteSet: { id: 'user-pack' },
      topicCount: 2,
      questionCount: 4,
    })
    renderLibrary()

    fireEvent.change(screen.getByLabelText('Browse files'), {
      target: { files: [new File(['# Topic'], 'notes.md', { type: 'text/markdown' })] },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Upload and process' }))

    expect(await screen.findByText('We found 2 topics and 4 possible questions.')).toBeInTheDocument()
    expect(axiosClient.post).toHaveBeenCalledWith('/notes/upload', expect.any(FormData))
    expect(await screen.findByRole('heading', { level: 3, name: 'My notes' })).toBeInTheDocument()
  })

  it('previews topics and removes an owned note after confirmation without reloading', async () => {
    axiosClient.get.mockImplementation((path) => {
      if (path === '/notes') {
        return Promise.resolve([
          { id: 'user-pack', title: 'My notes', source: 'user', ownerId: 'student-1' },
          { id: 'builtin', title: 'DBMS', source: 'prebuilt' },
        ])
      }
      if (path === '/notes/user-pack') return Promise.resolve({ topics: ['Indexes', 'Transactions'] })
      return Promise.resolve([])
    })
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true)
    renderLibrary()

    const ownNote = (await screen.findByRole('heading', { level: 3, name: 'My notes' })).closest('li')
    fireEvent.click(within(ownNote).getByRole('button', { name: 'Preview topics' }))
    expect(await screen.findByText('Indexes')).toBeInTheDocument()
    expect(screen.getByText('Transactions')).toBeInTheDocument()

    expect(screen.getAllByRole('button', { name: 'Delete' })).toHaveLength(1)
    fireEvent.click(within(ownNote).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(axiosClient.delete).toHaveBeenCalledWith('/notes/user-pack'))
    expect(await screen.findByRole('status')).toHaveTextContent('Deleted note set: My notes.')
    expect(screen.queryByRole('heading', { level: 3, name: 'My notes' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'DBMS' })).toBeInTheDocument()
    confirmSpy.mockRestore()
  })

  it('explains empty document errors from the server', async () => {
    axiosClient.post.mockRejectedValue(Object.assign(new Error('Empty document'), { code: 'EMPTY_DOCUMENT' }))
    renderLibrary()

    fireEvent.change(screen.getByLabelText('Browse files'), {
      target: { files: [new File([''], 'empty.pdf', { type: 'application/pdf' })] },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Upload and process' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('We could not find readable text in that document.')
  })

  it('submits pasted notes as JSON and displays server parsing feedback', async () => {
    axiosClient.post.mockResolvedValue({ topicCount: 6, questionCount: 8 })
    renderLibrary()

    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Networking' } })
    fireEvent.change(screen.getByLabelText('Note text'), { target: { value: 'TCP is a reliable transport protocol.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save pasted notes' }))

    expect(await screen.findByText('Saved "Networking" with 6 topics and 8 possible questions.')).toBeInTheDocument()
    expect(axiosClient.post).toHaveBeenCalledWith('/notes/upload', {
      title: 'Networking',
      text: 'TCP is a reliable transport protocol.',
      category: 'Other',
    })
  })

  it('loads a saved note into the editor and persists edits and category changes', async () => {
    axiosClient.get.mockImplementation((path) => {
      if (path === '/notes') {
        return Promise.resolve([
          { id: 'user-pack', title: 'Java', source: 'user', category: 'Java' },
        ])
      }
      return Promise.resolve({
        noteSet: {
          id: 'user-pack',
          title: 'Java',
          source: 'user',
          category: 'Java',
          content: 'The original Java notes.',
        },
      })
    })
    axiosClient.put.mockResolvedValue({
      noteSet: { title: 'Java collections' },
      topicCount: 2,
      questionCount: 6,
    })
    renderLibrary()

    const note = (await screen.findByRole('heading', { level: 3, name: 'Java' })).closest('li')
    fireEvent.click(within(note).getByRole('button', { name: 'Edit' }))
    expect(await screen.findByDisplayValue('The original Java notes.')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Java collections' } })
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'Collections' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() => expect(axiosClient.put).toHaveBeenCalledWith('/notes/user-pack', {
      title: 'Java collections',
      text: 'The original Java notes.',
      category: 'Collections',
    }))
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Saved "Java collections" with 2 topics and 6 possible questions.',
    )
  })

  it('searches and filters notes by category', async () => {
    axiosClient.get.mockResolvedValue([
      { id: 'java', title: 'Java Basics', source: 'prebuilt', category: 'Java', topics: ['Classes'] },
      { id: 'sql', title: 'Database Notes', source: 'prebuilt', category: 'DBMS', topics: ['Indexes'] },
    ])
    renderLibrary()

    expect(await screen.findByRole('heading', { level: 3, name: 'Java Basics' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Search notes'), { target: { value: 'indexes' } })
    expect(screen.getByRole('heading', { level: 3, name: 'Database Notes' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 3, name: 'Java Basics' })).not.toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Search notes'), { target: { value: '' } })
    fireEvent.change(screen.getByLabelText('Filter by category'), { target: { value: 'Java' } })
    expect(screen.getByRole('heading', { level: 3, name: 'Java Basics' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 3, name: 'Database Notes' })).not.toBeInTheDocument()
  })
})
