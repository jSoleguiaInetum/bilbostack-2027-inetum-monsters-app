import type { Archetype } from './validation.ts'
import rawQuestions from '../../../shared/questions.json' with { type: 'json' }

export interface Question {
  id: string
  text: string
  options: string[]
  correctIndex: number
  archetype: Archetype | 'universal' | 'crossover'
  difficulty: 1 | 2 | 3
}

export const QUESTIONS = rawQuestions as Question[]

const QUESTION_BANK_ARCHETYPES: Archetype[] = [
  'developer',
  'ux',
  'devops',
  'qa',
  'product',
  'management',
  'ia',
]

export function getQuestionsForArchetype(archetype: Archetype, excludeIds: string[] = []): Question[] {
  return QUESTIONS.filter((q) => q.archetype === archetype && !excludeIds.includes(q.id))
}

export function getUniversalQuestions(excludeIds: string[] = []): Question[] {
  return QUESTIONS.filter((q) => q.archetype === 'universal' && !excludeIds.includes(q.id))
}

export function getCrossoverQuestions(excludeIds: string[] = []): Question[] {
  return QUESTIONS.filter((q) => q.archetype === 'crossover' && !excludeIds.includes(q.id))
}

export function pickRandomQuestion(questions: Question[]): Question | null {
  if (questions.length === 0) return null
  return questions[Math.floor(Math.random() * questions.length)] ?? null
}

function ownQuestionPool(archetype: Archetype): Question[] {
  if (archetype === 'multiclass') return getUniversalQuestions()
  return getQuestionsForArchetype(archetype)
}

function pickRandomOtherArchetype(own: Archetype): Archetype {
  const candidates = QUESTION_BANK_ARCHETYPES.filter((archetype) => archetype !== own)
  const index = Math.floor(Math.random() * candidates.length)
  return candidates[index] ?? 'developer'
}

function buildBattleQuestions(archetype: Archetype, excludedIds: Set<string>): Question[] {
  const questions: Question[] = []
  const used = new Set(excludedIds)

  const ownPool = ownQuestionPool(archetype)
  for (let index = 0; index < 2; index++) {
    let question = pickRandomQuestion(ownPool.filter((item) => !used.has(item.id)))
    if (!question) {
      const fallback = getUniversalQuestions([...used])
      question = pickRandomQuestion(fallback)
    }
    if (question) {
      questions.push(question)
      used.add(question.id)
    }
  }

  const otherArchetype = pickRandomOtherArchetype(archetype)
  let third = pickRandomQuestion(getQuestionsForArchetype(otherArchetype, [...used]))
  if (!third) {
    const otherPool = QUESTION_BANK_ARCHETYPES.filter((item) => item !== archetype)
      .flatMap((item) => getQuestionsForArchetype(item, [...used]))
    third = pickRandomQuestion(otherPool)
  }
  if (third) {
    questions.push(third)
    used.add(third.id)
  }

  return questions
}

export function selectBattleQuestions(
  playerArchetype: Archetype,
  _opponentArchetype?: Archetype,
  answeredIds: string[] = [],
): { playerQuestions: Question[]; opponentQuestions: Question[] } {
  const playerQuestions = buildBattleQuestions(playerArchetype, new Set(answeredIds))
  const opponentArchetype = _opponentArchetype ?? playerArchetype
  const opponentQuestions = buildBattleQuestions(opponentArchetype, new Set(answeredIds))
  return { playerQuestions, opponentQuestions }
}

export function questionCreditArchetype(question: Question, userArchetype: Archetype): Archetype {
  if (question.archetype === 'universal' || question.archetype === 'crossover') {
    return userArchetype
  }
  return question.archetype
}
