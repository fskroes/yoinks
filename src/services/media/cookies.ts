import {accessSync, constants} from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type {CookieBrowser} from '../../contracts/index.js'
import {detectPlatform} from './platforms.js'

export function cookieArgs(url: string, browser: CookieBrowser = 'auto'): string[] {
  if (browser === 'none') return []
  if (browser !== 'auto') return ['--cookies-from-browser', browser]
  if (process.platform !== 'darwin') return []
  if (detectPlatform(url).key !== 'instagram') return []
  const stores = [
    path.join(os.homedir(), 'Library/Containers/com.apple.Safari/Data/Library/Cookies/Cookies.binarycookies'),
    path.join(os.homedir(), 'Library/Cookies/Cookies.binarycookies'),
  ]
  const readable = stores.some(store => {
    try {
      accessSync(store, constants.R_OK)
      return true
    } catch {
      return false
    }
  })
  return readable ? ['--cookies-from-browser', 'safari'] : []
}
