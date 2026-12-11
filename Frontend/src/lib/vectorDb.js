/**
 * Vector DB client supporting Pinecone, MongoDB Atlas Vector Search,
 * and an automatic Local In-Memory Vector Store fallback.
 */

const EMBEDDING_DIM = 128

export function getVectorDbBackend() {
  if (import.meta.env.VITE_PINECONE_API_KEY && import.meta.env.VITE_PINECONE_HOST) {
    return 'pinecone'
  }
  if (import.meta.env.VITE_MONGO_DATA_API_URL && import.meta.env.VITE_MONGO_API_KEY) {
    return 'mongodb'
  }
  return 'local'
}

export function getVectorDbLabel() {
  const backend = getVectorDbBackend()
  if (backend === 'pinecone') return 'Pinecone Vector DB'
  if (backend === 'mongodb') return 'MongoDB Vector DB'
  return 'Local Vector Store (In-Memory)'
}

/**
 * Splits document text into overlapping chunks for vector indexing.
 */
export function chunkText(text, { chunkSize = 500, overlap = 80 } = {}) {
  const normalized = text.replace(/\r\n/g, '\n').trim()
  if (!normalized) return []

  const chunks = []
  let start = 0
  while (start < normalized.length) {
    const end = Math.min(start + chunkSize, normalized.length)
    chunks.push(normalized.slice(start, end).trim())
    if (end >= normalized.length) break
    start = Math.max(0, end - overlap)
  }
  return chunks
}

/**
 * Generates a normalized 128-dim feature-hashed embedding vector for text.
 * Used for local cosine similarity and as a fallback when no external embedding API is set.
 */
export function embedText(text) {
  const vec = new Float32Array(EMBEDDING_DIM)
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)

  for (const token of tokens) {
    let hash = 2166136261
    for (let i = 0; i < token.length; i++) {
      hash ^= token.charCodeAt(i)
      hash = Math.imul(hash, 16777619)
    }
    const idx = Math.abs(hash) % EMBEDDING_DIM
    vec[idx] += 1
  }

  let norm = 0
  for (let i = 0; i < EMBEDDING_DIM; i++) norm += vec[i] * vec[i]
  norm = Math.sqrt(norm) || 1
  for (let i = 0; i < EMBEDDING_DIM; i++) vec[i] /= norm

  return Array.from(vec)
}

function cosineSimilarity(a, b) {
  let dot = 0
  const len = Math.min(a.length, b.length)
  for (let i = 0; i < len; i++) dot += a[i] * b[i]
  return dot
}

// In-memory store for local fallback
const localVectors = []

export async function upsertDocumentChunks(docName, text) {
  const chunks = chunkText(text)
  const records = chunks.map((content, index) => ({
    id: `${docName}::chunk-${index}-${Date.now()}`,
    values: embedText(content),
    metadata: {
      docName,
      chunkIndex: index,
      text: content,
    },
  }))

  const backend = getVectorDbBackend()

  if (backend === 'pinecone') {
    const host = import.meta.env.VITE_PINECONE_HOST.replace(/\/+$/, '')
    const res = await fetch(`${host}/vectors/upsert`, {
      method: 'POST',
      headers: {
        'Api-Key': import.meta.env.VITE_PINECONE_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ vectors: records }),
    })
    if (!res.ok) {
      throw new Error(`Pinecone upsert failed (${res.status})`)
    }
    return { backend, count: records.length }
  }

  if (backend === 'mongodb') {
    const url = import.meta.env.VITE_MONGO_DATA_API_URL.replace(/\/+$/, '')
    const res = await fetch(`${url}/action/insertMany`, {
      method: 'POST',
      headers: {
        'api-key': import.meta.env.VITE_MONGO_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        dataSource: import.meta.env.VITE_MONGO_DATA_SOURCE || 'Cluster0',
        database: import.meta.env.VITE_MONGO_DB || 'pulsework',
        collection: import.meta.env.VITE_MONGO_COLLECTION || 'document_chunks',
        documents: records.map((r) => ({
          _id: r.id,
          embedding: r.values,
          ...r.metadata,
        })),
      }),
    })
    if (!res.ok) {
      throw new Error(`MongoDB Vector upsert failed (${res.status})`)
    }
    return { backend, count: records.length }
  }

  // Local fallback
  localVectors.push(...records)
  return { backend: 'local', count: records.length }
}

export async function queryDocumentChunks(question, { topK = 4 } = {}) {
  const queryVector = embedText(question)
  const backend = getVectorDbBackend()

  if (backend === 'pinecone') {
    const host = import.meta.env.VITE_PINECONE_HOST.replace(/\/+$/, '')
    const res = await fetch(`${host}/query`, {
      method: 'POST',
      headers: {
        'Api-Key': import.meta.env.VITE_PINECONE_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        vector: queryVector,
        topK,
        includeMetadata: true,
      }),
    })
    if (!res.ok) {
      throw new Error(`Pinecone query failed (${res.status})`)
    }
    const data = await res.json()
    return (data.matches || []).map((m) => ({
      id: m.id,
      score: m.score ?? 0,
      docName: m.metadata?.docName || 'Attachment',
      chunkIndex: m.metadata?.chunkIndex ?? 0,
      text: m.metadata?.text || '',
    }))
  }

  if (backend === 'mongodb') {
    const url = import.meta.env.VITE_MONGO_DATA_API_URL.replace(/\/+$/, '')
    const res = await fetch(`${url}/action/aggregate`, {
      method: 'POST',
      headers: {
        'api-key': import.meta.env.VITE_MONGO_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        dataSource: import.meta.env.VITE_MONGO_DATA_SOURCE || 'Cluster0',
        database: import.meta.env.VITE_MONGO_DB || 'pulsework',
        collection: import.meta.env.VITE_MONGO_COLLECTION || 'document_chunks',
        pipeline: [
          {
            $vectorSearch: {
              index: import.meta.env.VITE_MONGO_VECTOR_INDEX || 'vector_index',
              path: 'embedding',
              queryVector,
              numCandidates: topK * 10,
              limit: topK,
            },
          },
          {
            $project: {
              _id: 1,
              docName: 1,
              chunkIndex: 1,
              text: 1,
              score: { $meta: 'vectorSearchScore' },
            },
          },
        ],
      }),
    })
    if (!res.ok) {
      throw new Error(`MongoDB Vector query failed (${res.status})`)
    }
    const data = await res.json()
    return (data.documents || []).map((d) => ({
      id: d._id,
      score: d.score ?? 0,
      docName: d.docName || 'Attachment',
      chunkIndex: d.chunkIndex ?? 0,
      text: d.text || '',
    }))
  }

  // Local fallback
  return localVectors
    .map((record) => ({
      id: record.id,
      score: cosineSimilarity(queryVector, record.values),
      docName: record.metadata.docName,
      chunkIndex: record.metadata.chunkIndex,
      text: record.metadata.text,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK)
}
