export default function RubricEditor({ contentWeight = 0.6, deliveryWeight = 0.4, onChange }) {
  return (
    <section className="rounded-card border border-slate-200 bg-white p-4">
      <h2 className="font-bold">Interview rubric</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-semibold">Content<input type="number" min="0" max="1" step="0.01" value={contentWeight} onChange={(event) => onChange?.('contentWeight', Number(event.target.value))} className="mt-1 w-full rounded-lg border border-slate-300 p-2" /></label>
        <label className="text-sm font-semibold">Delivery<input type="number" min="0" max="1" step="0.01" value={deliveryWeight} onChange={(event) => onChange?.('deliveryWeight', Number(event.target.value))} className="mt-1 w-full rounded-lg border border-slate-300 p-2" /></label>
      </div>
    </section>
  )
}
