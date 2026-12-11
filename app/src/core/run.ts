import type { RunResult } from './types'

/**
 * 上一局的结算结果。
 * 路由之间不传大对象，用一个模块级槽位承接；result 页读一次即可。
 */
export const Run: { last: RunResult | null } = { last: null }
