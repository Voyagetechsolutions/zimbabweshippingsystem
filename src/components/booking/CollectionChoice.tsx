import { useBookingCollections } from '@/utils/bookingCollections';

export default function CollectionChoice({ selection }: { selection: ReturnType<typeof useBookingCollections> }) {
  if (!selection.ready) return null;
  if (selection.loading) return <p role="status" className="text-sm">Checking collection routes and dates…</p>;
  if (selection.failed) return (
    <p role="alert" className="text-sm">Could not load collection dates.{' '}
      <button type="button" className="underline" onClick={selection.reload}>Try again</button>
    </p>
  );

  const { route, date, routes } = selection;
  return (
    <div className="space-y-3 rounded-lg border p-4">
      {route && <label className="block text-sm font-medium">
        Collection route
        <select className="mt-1 block w-full rounded border bg-background p-2" value={route.id} onChange={(event) => selection.selectRoute(event.target.value)}>
          {routes.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
        </select>
      </label>}
      {date && <label className="block text-sm font-medium">
        Collection date
        <select className="mt-1 block w-full rounded border bg-background p-2" value={date.id} onChange={(event) => selection.selectDate(event.target.value)}>
          {route?.dates.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
      </label>}
      {!date && <p role="status" className="text-sm">{route ? 'There are no published collection dates for this route.' : 'There is no collection route for this address yet.'} You can book now and our team will confirm collection.</p>}
    </div>
  );
}
