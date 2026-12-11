
/**
 * Streams a grounded answer from Groq based on retrieved vector chunks.
 */
export async function streamDocumentAnswer(
  question,
  chunks,
  { model = 'openai/gpt-oss-20b', signal, onChunk } = {}
) {
  const apiKey = import.meta.env.VITE_GROQ_API_KEY
  if (!apiKey || !apiKey.trim()) {
    throw new Error('Groq API key is not configured. Add VITE_GROQ_API_KEY to your .env file.')
  }

  const context = chunks.length
    ? chunks.map((c, i) => `[Source ${i + 1}: ${c.docName}]\n${c.text}`).join('\n\n')
    : 'No document context available.'

  const timeoutController = new AbortController()
  const timeoutId = setTimeout(() => timeoutController.abort(), 20000)
  const onExternalAbort = () => timeoutController.abort()
  signal?.addEventListener('abort', onExternalAbort, { once: true })

  try {
    const response = await fetch(GROQ_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey.trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 500,
        stream: true,
        messages: [
          {
            role: 'system',
            content:
              'You are PulseWorks AI. Answer the user question using ONLY the provided attachment document excerpts. Be concise and cite the source file name when relevant. If the answer is not in the excerpts, say so clearly.',
          },
          {
            role: 'user',
            content: `Document Excerpts:\n${context}\n\nQuestion: ${question}`,
          },
        ],
      }),
      signal: timeoutController.signal,
    })

    if (!response.ok) {
      let message = `Groq API error (${response.status})`
      try {
        const errBody = await response.json()
        if (errBody?.error?.message) message = errBody.error.message
      } catch {
        // ignore
      }
      throw new Error(message)
    }

    const reader = response.body?.getReader()
    if (!reader) throw new Error('Streaming is not supported in this browser.')

    const decoder = new TextDecoder()
    let buffer = ''
    let fullText = ''

    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() || ''

      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed || !trimmed.startsWith('data:')) continue
        const payload = trimmed.slice(5).trim()
        if (payload === '[DONE]') return fullText

        try {
          const parsed = StreamChunkSchema.safeParse(JSON.parse(payload))
          if (parsed.success) {
            const delta = parsed.data.choices[0].delta.content
            if (delta) {
              fullText += delta
              onChunk?.(fullText)
            }
          }
        } catch {
          // ignore
        }
      }
    }

    return fullText
  } finally {
    clearTimeout(timeoutId)
    signal?.removeEventListener('abort', onExternalAbort)
  }
}
