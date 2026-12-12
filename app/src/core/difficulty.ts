/** 题目生成与数值配置由 Web 版和原生版共用。 */
import { config, rules } from '../../../config/gameplay'
import type { Chapter, LevelConfig } from './types'

export const LEVELS: LevelConfig[] = config.levels
export const CHAPTERS: Chapter[] = config.board.chapters
export const generateQuestions = rules.generateQuestions
