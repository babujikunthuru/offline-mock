const BANKS = [
  { key: 'openers', label: 'Openers' },
  { key: 'reactions', label: 'Reactions' },
  { key: 'transitions', label: 'Transitions' },
]

export default function PhraseBankEditor({ phraseBanks, onChange }) {
  const updatePhrase = (bank, index, value) => {
    const updated = [...(phraseBanks[bank] || [])]
    updated[index] = value
    onChange({ ...phraseBanks, [bank]: updated })
  }

  const addPhrase = (bank) => {
    onChange({ ...phraseBanks, [bank]: [...(phraseBanks[bank] || []), ''] })
  }

  const removePhrase = (bank, index) => {
    onChange({
      ...phraseBanks,
      [bank]: (phraseBanks[bank] || []).filter((_, itemIndex) => itemIndex !== index),
    })
  }

  const movePhrase = (bank, index, direction) => {
    const phrases = [...(phraseBanks[bank] || [])]
    const target = index + direction
    if (target < 0 || target >= phrases.length) return
    ;[phrases[index], phrases[target]] = [phrases[target], phrases[index]]
    onChange({ ...phraseBanks, [bank]: phrases })
  }

  return (
    <div className="space-y-4">
      {BANKS.map(({ key, label }) => (
        <section key={key} className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-bold">{label}</h3>
              <p className="text-xs text-slate-500">At least 10 unique entries required.</p>
            </div>
            <button type="button" onClick={() => addPhrase(key)} className="min-h-9 rounded-lg border border-slate-300 px-3 text-sm font-semibold">Add entry</button>
          </div>
          <ol className="space-y-2">
            {(phraseBanks[key] || []).map((phrase, index) => (
              <li key={`${key}-${index}`} className="flex items-center gap-2">
                <span className="w-7 shrink-0 text-right text-xs text-slate-500">{index + 1}.</span>
                <input
                  type="text"
                  value={phrase}
                  onChange={(event) => updatePhrase(key, index, event.target.value)}
                  aria-label={`${label} entry ${index + 1}`}
                  className="min-h-10 min-w-0 flex-1 rounded-lg border border-slate-300 px-3 text-sm focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-100"
                />
                <button type="button" onClick={() => movePhrase(key, index, -1)} disabled={index === 0} aria-label={`Move ${label} entry ${index + 1} up`} className="min-h-9 rounded-md px-2 text-sm disabled:opacity-30">↑</button>
                <button type="button" onClick={() => movePhrase(key, index, 1)} disabled={index === phraseBanks[key].length - 1} aria-label={`Move ${label} entry ${index + 1} down`} className="min-h-9 rounded-md px-2 text-sm disabled:opacity-30">↓</button>
                <button type="button" onClick={() => removePhrase(key, index)} aria-label={`Delete ${label} entry ${index + 1}`} className="min-h-9 rounded-md px-2 text-sm font-semibold text-red-700 hover:bg-red-50">Delete</button>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  )
}
