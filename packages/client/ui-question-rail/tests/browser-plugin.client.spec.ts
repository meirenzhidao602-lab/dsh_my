import { describe, expect, it } from 'vitest'
import { apply, inject, name } from '../src/client/index.ts'
import { apply as applyNode } from '../src/index.ts'

describe('ui-question-rail package entries', () => {
  it('declares its browser plugin identity and dependencies', () => {
    expect(name).toBe('ui-question-rail')
    expect(inject).toEqual(['slots', 'sessions'])
    expect(apply).toBeTypeOf('function')
  })

  it('keeps the node entry inert', () => {
    expect(applyNode).toBeTypeOf('function')
    applyNode()
  })
})
