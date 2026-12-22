import type { DatabaseSync } from 'node:sqlite'

export type Submission = { key: string; fingerprint: string }
/** Called inside the job creation transaction, so a lost HTTP response cannot duplicate work. */
export function submissions(db: DatabaseSync) {
  db.exec('CREATE TABLE IF NOT EXISTS goal_submissions (key TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, kind TEXT NOT NULL, target TEXT NOT NULL)')
  return {
    get(input: Submission, kind: 'coding' | 'document'): string | undefined {
      const row = db.prepare('SELECT * FROM goal_submissions WHERE key=?').get(input.key)
      if (!row) return undefined
      if (row.fingerprint !== input.fingerprint || row.kind !== kind) throw new Error('Submission ID already used for another goal.')
      return String(row.target)
    },
    put(input: Submission, kind: 'coding' | 'document', target: string) {
      db.prepare('INSERT INTO goal_submissions VALUES (?,?,?,?)').run(input.key, input.fingerprint, kind, target)
    },
  }
}
