import { useEffect, useRef, useState } from 'react'
import { AlertCircle, Database, FileText, Send, Sparkles, Upload } from 'lucide-react'
import { streamDocumentAnswer } from '../../lib/groqApi.js'
import { getVectorDbLabel, queryDocumentChunks, upsertDocumentChunks } from '../../lib/vectorDb.js'

export default function DocumentsView({ aiModel }) {
  const [documents, setDocuments] = useState([])
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [sources, setSources] = useState([])
  const [uploading, setUploading] = useState(false)
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState('')
  const abortRef = useRef(null)
  const vectorDbLabel = getVectorDbLabel()

  useEffect(() => {
    return () => abortRef.current?.abort()
  }, [])

  async function handleFileUpload(event) {
    const files = Array.from(event.target.files || [])
    if (!files.length) return

    setUploading(true)
    setError('')
    try {
      for (const file of files) {
        const text = await file.text()
        if (!text.trim()) {
          throw new Error(`"${file.name}" has no readable text content.`)
        }
        const { count } = await upsertDocumentChunks(file.name, text)
        setDocuments((prev) => [
          { id: `${file.name}-${Date.now()}`, name: file.name, size: file.size, chunks: count },
          ...prev,
        ])
      }
    } catch (err) {
      setError(err.message || 'Failed to index attachment.')
    } finally {
      setUploading(false)
      event.target.value = ''
    }
  }

  async function handleAsk(event) {
    event.preventDefault()
    const trimmed = question.trim()
    if (!trimmed || asking) return

    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    setAsking(true)
    setError('')
    setAnswer('')
    setSources([])

    try {
      const matchedChunks = await queryDocumentChunks(trimmed, { topK: 4 })
      setSources(matchedChunks)

      await streamDocumentAnswer(trimmed, matchedChunks, {
        model: aiModel,
        signal: controller.signal,
        onChunk: (text) => setAnswer(text),
      })
    } catch (err) {
      if (err.name === 'AbortError' || err.name === 'CanceledError') return
      setError(err.message || 'Failed to answer question.')
    } finally {
      setAsking(false)
    }
  }

  return (
    <div className="workspace-view">
      <div className="welcome-row">
        <div>
          <p className="eyebrow">DOCUMENT INTELLIGENCE</p>
          <h1>Ask Questions on Attachment Documents</h1>
          <p className="welcome-subtitle">
            Upload documents to index them in your Vector DB and ask grounded questions with streaming AI answers.
          </p>
        </div>
        <span className="api-badge connected">
          <Database size={13} style={{ marginRight: 5, verticalAlign: '-2px' }} />
          {vectorDbLabel}
        </span>
      </div>

      <div className="analytics-grid">
        <section className="analytics-panel">
          <div className="ai-insights-header">
            <h2>1. Attach Documents</h2>
            <label className="primary-button" style={{ cursor: 'pointer' }}>
              <Upload size={15} />
              {uploading ? 'Indexing...' : 'Upload file'}
              <input
                type="file"
                accept=".txt,.md,.csv,.json,.log"
                multiple
                onChange={handleFileUpload}
                disabled={uploading}
                style={{ display: 'none' }}
              />
            </label>
          </div>

          {documents.length === 0 ? (
            <p className="ai-placeholder">
              No attachments yet. Upload <code>.txt</code>, <code>.md</code>, <code>.csv</code>, or <code>.json</code> files to index them.
            </p>
          ) : (
            <ul className="ai-insights-list">
              {documents.map((doc) => (
                <li key={doc.id} className="ai-insight-item">
                  <FileText size={16} style={{ marginTop: 3, color: '#6366f1', flexShrink: 0 }} />
                  <div>
                    <strong className="ai-insight-lead">{doc.name}</strong>
                    <div style={{ fontSize: 12, color: '#6b7280' }}>
                      {doc.chunks} vector chunks · {(doc.size / 1024).toFixed(1)} KB
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="analytics-panel">
          <div className="ai-insights-header">
            <div className="ai-insights-title">
              <Sparkles size={18} />
              <h2>2. Ask a Question</h2>
            </div>
          </div>

          <form onSubmit={handleAsk} style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask anything about your attached documents..."
              disabled={documents.length === 0 || asking}
              style={{
                flex: 1,
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid #d1d5db',
                fontSize: 14,
              }}
            />
            <button
              type="submit"
              className="primary-button"
              disabled={documents.length === 0 || !question.trim() || asking}
            >
              <Send size={15} />
              {asking ? 'Asking...' : 'Ask'}
            </button>
          </form>

          {error && (
            <div className="ai-error" role="alert" style={{ marginBottom: 12 }}>
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          )}

          {asking && !answer && <p className="ai-placeholder">Searching Vector DB &amp; streaming answer...</p>}

          {answer && (
            <div className="ai-output" style={{ marginBottom: 14 }}>
              <p style={{ whiteSpace: 'pre-wrap' }}>
                {answer.replace(/\*\*/g, '')}
                {asking && <span className="ai-cursor" aria-hidden="true" />}
              </p>
            </div>
          )}

          {sources.length > 0 && (
            <div style={{ borderTop: '1px solid #eceef2', paddingTop: 12 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: '#4b5563', marginBottom: 6 }}>
                Retrieved Vector Chunks ({sources.length})
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {sources.map((src) => (
                  <div
                    key={src.id}
                    style={{
                      fontSize: 12,
                      color: '#4b5563',
                      background: '#f9fafb',
                      padding: '8px 10px',
                      borderRadius: 8,
                    }}
                  >
                    <strong>{src.docName}</strong> (chunk #{src.chunkIndex + 1} · score {src.score.toFixed(2)}):{' '}
                    {src.text.slice(0, 140)}
                    {src.text.length > 140 ? '...' : ''}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
