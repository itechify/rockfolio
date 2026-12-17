import { loadAll, type catalogState } from './catalog'

export type Catalogs = ReturnType<typeof catalogState> | null

export function CatalogStatus({ status }: { status: Catalogs }) {
  if (!status || (!status.loading && !status.missing.length)) return null
  return (
    <div className="catalog-status" role="status">
      {status.loading && 'Checking other channels… '}
      {status.missing.length > 0 && (
        <>
          Couldn’t load {status.missing.map((p) => p.name).join(', ')}.{' '}
          <button onClick={() => void loadAll()}>Try again</button>
        </>
      )}
    </div>
  )
}
