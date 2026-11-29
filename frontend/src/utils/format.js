const dateTimeFormatter = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
})

const clockFormatter = new Intl.DateTimeFormat('zh-CN', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
})

function toDate(timestamp) {
  const value = Number(timestamp)

  if (!Number.isFinite(value)) {
    return null
  }

  // The backend stores milliseconds. These extra guards also keep older
  // demos (seconds) and accidental microsecond timestamps readable.
  let milliseconds = value
  if (value > 0 && value < 1e11) {
    milliseconds = value * 1000
  } else if (value > 1e14) {
    milliseconds = value / 1000
  }

  const date = new Date(milliseconds)
  return Number.isNaN(date.getTime()) ? null : date
}

export function formatTimestamp(timestamp) {
  const date = toDate(timestamp)
  return date ? dateTimeFormatter.format(date).replace(/\//g, '-') : '—'
}

export function formatClock(date = new Date()) {
  return clockFormatter.format(date)
}
