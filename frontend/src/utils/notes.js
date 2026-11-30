export function extractNoteSets(payload) {
  if (Array.isArray(payload)) return payload
  for (const key of ['noteSets', 'notes', 'items']) {
    if (Array.isArray(payload?.[key])) return payload[key]
  }
  return []
}

export function getNoteId(note) {
  const id = note?.id ?? note?._id ?? note?.noteSetId
  return id === null || id === undefined ? '' : String(id)
}

export function getNoteTitle(note) {
  return note?.title || note?.name || 'Untitled note set'
}

export function getNoteCounts(note) {
  return {
    topics: Number(note?.topicCount ?? note?.noteSet?.topicCount ?? 0),
    questions: Number(note?.questionCount ?? note?.noteSet?.questionCount ?? 0),
  }
}
