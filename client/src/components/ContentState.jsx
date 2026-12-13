import { PageLoader } from './Loader'
export default function ContentState({ loading, error, retry, empty = false, children }) {
  if (loading) return <PageLoader label="Loading stories" />
  if (error)
    return (
      <div className="state-panel" role="alert">
        <p>{error.message || String(error)}</p>
        <button className="btn btn-ghost" onClick={retry}>
          Try again
        </button>
      </div>
    )
  if (empty) return <div className="state-panel">{children || 'No content matches your selection.'}</div>
  return null
}
