import { AES, Utf8 } from 'crypto-es'
import pkg from '../../package.json'
import { assert, assertFiniteNumber } from '@/utils/assert'

// 数据加密
export const encryptData = (data: any): string => {
  // JSON silently changes NaN/Infinity into null. Refuse the write so the last
  // usable save is retained instead of being replaced with corrupted data.
  const jsonStr = JSON.stringify(data, (key, value) => {
    if (typeof value === 'number') assertFiniteNumber(value, `Save value ${key || '<root>'}`)
    return value
  })
  assert(typeof jsonStr === 'string', 'Save data must serialize to JSON')
  return AES.encrypt(jsonStr, pkg.name).toString()
}

// 数据解密
export const decryptData = (data: string): any => {
  try {
    const bytes = AES.decrypt(data, pkg.name)
    const decryptedStr = bytes.toString(Utf8)
    return JSON.parse(decryptedStr)
  } catch (error) {
    console.error(error)
    return {}
  }
}
