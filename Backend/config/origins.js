const developmentOrigins = ['http://localhost:5173']

export function getAllowedOrigins(env = process.env) {
  const isProduction = env.NODE_ENV === 'production'
  const configuredOrigins = env.CORS_ORIGINS
  const origins = configuredOrigins === undefined
    ? (isProduction ? [] : developmentOrigins)
    : configuredOrigins.split(',').map((origin) => origin.trim()).filter(Boolean)

  if (isProduction && origins.length === 0) {
    throw new Error('CORS_ORIGINS must contain at least one HTTPS frontend origin in production.')
  }

  if (isProduction) {
    for (const origin of origins) {
      let parsedOrigin
      try {
        parsedOrigin = new URL(origin)
      } catch {
        throw new Error('CORS_ORIGINS must contain only valid HTTPS frontend origins in production.')
      }

      if (parsedOrigin.protocol !== 'https:' || parsedOrigin.origin !== origin) {
        throw new Error('CORS_ORIGINS must contain only valid HTTPS frontend origins in production.')
      }
    }
  }

  return origins
}
