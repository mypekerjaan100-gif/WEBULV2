import { useEffect, useRef } from 'react'

export default function LazyEvidenceThumb({
  evidenceId,
  url,
  error = false,
  onRequest,
  alt = '',
  imgClassName = '',
  title = '',
  loadingClassName = 'lembur-evidence-loading',
  loadingLabel = 'Memuat foto...',
  errorLabel = 'Foto gagal dimuat',
}) {
  const holderRef = useRef(null)

  useEffect(() => {
    if (url || error || !evidenceId || !holderRef.current) return undefined
    if (typeof IntersectionObserver === 'undefined') {
      onRequest?.(evidenceId)
      return undefined
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        onRequest?.(evidenceId)
        observer.disconnect()
      }
    }, { rootMargin: '200px' })
    observer.observe(holderRef.current)
    return () => observer.disconnect()
  }, [error, evidenceId, onRequest, url])

  if (url) {
    return <img src={url} alt={alt} className={imgClassName || undefined} title={title || undefined} loading="lazy" decoding="async" />
  }
  return <span ref={holderRef} className={loadingClassName} title={title || undefined}>{error ? errorLabel : loadingLabel}</span>
}
