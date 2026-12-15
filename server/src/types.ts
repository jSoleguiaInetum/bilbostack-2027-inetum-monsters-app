export interface UserRow {
  id: string
  email: string
  name: string
  archetype: string
  role: 'participant' | 'admin'
  created_at: Date | string
}

export interface UserWithPasswordRow extends UserRow {
  password_hash: string | null
}
