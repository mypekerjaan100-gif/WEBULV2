import { useCallback, useEffect, useRef, useState } from 'react'

// Tautan foto pegawai diminta per baris saat mendekati layar atau saat viewer
// dibuka. Cache signed URL di repository tetap dipakai sehingga tidak dobel.
export function useLazyEmployeePhotoUrls(resetKey) {
  const [urls, setUrls] = useState({})
  const [errors, setErrors] = useState({})
  const pendingRef = useRef(new Set())

  const ensure = useCallback(async (photoId) => {
    if (!photoId || pendingRef.current.has(photoId)) return null
    pendingRef.current.add(photoId)
    setErrors((prev) => {
      if (!prev[photoId]) return prev
      const next = { ...prev }
      delete next[photoId]
      return next
    })
    try {
      const { createEmployeePhotoSignedUrl } = await import('../../data/employeePhotoRepository.js')
      const signed = await createEmployeePhotoSignedUrl(photoId)
      setUrls((prev) => (prev[photoId] ? prev : { ...prev, [photoId]: signed.signedUrl }))
      return signed.signedUrl
    } catch {
      setErrors((prev) => ({ ...prev, [photoId]: true }))
      return null
    } finally {
      pendingRef.current.delete(photoId)
    }
  }, [])

  useEffect(() => {
    pendingRef.current.clear()
    setUrls({})
    setErrors({})
  }, [resetKey])

  return { urls, errors, ensure }
}
