import { describe, expect, it } from 'vitest'
import { defaultIdCode, idCodeProblem, taskIdText, uniqueIdCode } from '../src/domain/taskIds'

describe('Task ID = project code + number within the project (0019)', () => {
  it('default codes, the same rule as default_id_code() in the database', () => {
    expect(defaultIdCode({ name: '2041--Utility Work Lamps', kind: 'project', system_key: null })).toBe('2041')
    expect(defaultIdCode({ name: 'Andon Jidoka System', kind: 'project', system_key: null })).toBe('ANDO')
    expect(defaultIdCode({ name: '00.Timelog--Training & Self Development 교육', kind: 'timelog', system_key: null })).toBe('TRAI')
    expect(defaultIdCode({ name: '일반업무(Mail발송…)', kind: 'local_section', system_key: 'general' })).toBe('GEN')
    expect(defaultIdCode({ name: '회의(개발, 품질)', kind: 'local_section', system_key: 'meeting' })).toBe('MTG')
    expect(defaultIdCode({ name: '품질 회의', kind: 'project', system_key: null })).toBe('PRJ')
  })

  it('a code already used gets 2, 3, … after its first 4 characters; ETC is never given', () => {
    expect(uniqueIdCode('ANDO', new Set())).toBe('ANDO')
    expect(uniqueIdCode('ANDO', new Set(['ANDO', 'ANDO2']))).toBe('ANDO3')
    expect(uniqueIdCode('ETC', new Set())).toBe('ETC2')
  })

  it('admins type a code: 2–6 capitals or digits, not ETC, not used by another project', () => {
    const projects = [{ id: 'a', id_code: 'ANDO', name: 'Andon' }, { id: 'b', id_code: 'GEN', name: '일반업무' }]
    expect(idCodeProblem('an', projects, 'a')).toBeNull() // capitals are made for you
    expect(idCodeProblem('A', projects, 'a')).toMatch(/2~6/)
    expect(idCodeProblem('etc', projects, 'a')).toMatch(/ETC/)
    expect(idCodeProblem('GEN', projects, 'a')).toMatch(/일반업무/)
    expect(idCodeProblem('ANDO', projects, 'a')).toBeNull()
  })

  it('shows CODE-0003, ETC for tasks with no project, and the old T-0012 before 0019', () => {
    const byId = new Map([['p1', { id_code: 'ANDO' }]])
    expect(taskIdText({ task_no: 12, project_no: 3, group_project_id: 'p1' }, byId)).toBe('ANDO-0003')
    expect(taskIdText({ task_no: 12, project_no: 7, group_project_id: null }, byId)).toBe('ETC-0007')
    expect(taskIdText({ task_no: 12, project_no: null, group_project_id: 'p1' }, byId)).toBe('T-0012')
    expect(taskIdText({ task_no: 12, project_no: 3, group_project_id: 'p1' }, new Map())).toBe('T-0012')
  })
})
