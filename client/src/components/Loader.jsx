export function PageLoader({ label = 'Loading', className = '' }) {
  return (
    <div role="status" className={'game-loader ' + className}>
      <span className="load-meter" aria-hidden="true" />
      <span>{label}</span>
    </div>
  )
}
