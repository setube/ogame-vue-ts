import CryptoJS from 'crypto-js'
import { APP_ID } from '@/config/brand'

// 数据加密
export const encryptData = (data: any): string => {
  try {
    const jsonStr = JSON.stringify(data)
    return CryptoJS.AES.encrypt(jsonStr, APP_ID).toString()
  } catch (error) {
    console.error(error)
  }
  return ''
}

// 数据解密
export const decryptData = (data: string): any => {
  try {
    const bytes = CryptoJS.AES.decrypt(data, APP_ID)
    const decryptedStr = bytes.toString(CryptoJS.enc.Utf8)
    return JSON.parse(decryptedStr)
  } catch (error) {
    console.error(error)
    return {}
  }
}
