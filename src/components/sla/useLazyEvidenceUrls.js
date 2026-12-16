import { useCallback, useEffect, useRef, useState } from 'react'

// Meminta signed URL hanya untuk bukti yang benar-benar akan ditampilkan.
// Cache signed URL di repository tetap dipakai sehingga preview tidak meminta ulang.
export function useLazyEvidenceUrls(resetKey) {
  const [urls, setUrls] = useState({})
  const [errors, setErrors] = useState({})
  const pendingRef = useRef(new Set())

  const ensure = useCallback(async (evidenceId) => {
    if (!evidenceId || pendingRef.current.has(evidenceId)) return null
    pendingRef.current.add(evidenceId)
    setErrors((prev) => {
      if (!prev[evidenceId]) return prev
      const next = { ...prev }
      delete next[evidenceId]
      return next
    })
    try {
      const { createOvertimeEvidenceSignedUrl } = await import('../../data/overtimeEvidenceRepository.js')
      const signed = await createOvertimeEvidenceSignedUrl(evidenceId)
      setUrls((prev) => (prev[evidenceId] ? prev : { ...prev, [evidenceId]: signed.signedUrl }))
      return signed.signedUrl
    } catch {
      setErrors((prev) => ({ ...prev, [evidenceId]: true }))
      return null
    } finally {
      pendingRef.current.delete(evidenceId)
    }
  }, [])

  useEffect(() => {
    pendingRef.current.clear()
    setUrls({})
    setErrors({})
  }, [resetKey])

  return { urls, errors, ensure }
}
