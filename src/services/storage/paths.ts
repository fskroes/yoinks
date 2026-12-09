import os from 'node:os'
import path from 'node:path'

export function getConfigDir(): string {
  return process.env['YOINKS_CONFIG_DIR'] || path.join(os.homedir(), '.config', 'yoinks')
}

export function getDataDir(): string {
  return process.env['YOINKS_DATA_DIR'] || path.join(os.homedir(), '.yoinks')
}

export function getDefaultOutDir(): string {
  return process.env['YOINKS_OUT_DIR'] || path.join(os.homedir(), 'Downloads')
}

export function getHistoryFile(): string {
  return path.join(getConfigDir(), 'history.json')
}

export function getAsksFile(): string {
  return path.join(getConfigDir(), 'asks.jsonl')
}

export function getConfigFile(): string {
  return path.join(getConfigDir(), 'config.json')
}
