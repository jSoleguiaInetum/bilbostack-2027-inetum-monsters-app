import type { Archetype } from '../monster/types'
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

// Arquetipos con banco de preguntas propio (multiclass no tiene banco espec��fico).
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

/** 2 preguntas del arquetipo propio + 1 de otro arquetipo aleatorio distinto. */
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

/**
 * P1 (reuni��n 2026-12-23): 3 preguntas por combate �?" 2 del arquetipo del
 * participante y 1 de otro arquetipo aleatorio distinto al suyo. Aplica
 * tambiǸn cuando ambos participantes comparten arquetipo (ya no se usa el
 * banco universal por coincidencia). El arquetipo del rival no interviene en
 * las preguntas del jugador; `opponentQuestions` se calcula con el mismo
 * criterio para el rival.
 */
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

/**
 * Arquetipo al que se acredita el acierto de una pregunta: el de la propia
 * pregunta si es uno de los 8 arquetipos; si es universal/crossover (fallback
 * de multiclass), el del participante.
 */
export function questionCreditArchetype(question: Question, userArchetype: Archetype): Archetype {
  if (question.archetype === 'universal' || question.archetype === 'crossover') {
    return userArchetype
  }
  return question.archetype
}
