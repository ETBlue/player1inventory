import type { DocumentNode, FieldNode, OperationDefinitionNode } from 'graphql'
import { describe, expect, it } from 'vitest'
import {
  HouseholdMemberEmailsDocument,
  HouseholdMembersDocument,
} from '@/generated/graphql'

/** The field names `householdMembers { … }` selects in a document. */
function personFields(document: DocumentNode): string[] {
  const operation = document.definitions.find(
    (d): d is OperationDefinitionNode => d.kind === 'OperationDefinition',
  )
  const root = operation?.selectionSet.selections.find(
    (s): s is FieldNode =>
      s.kind === 'Field' && s.name.value === 'householdMembers',
  )
  return (root?.selectionSet?.selections ?? [])
    .filter((s): s is FieldNode => s.kind === 'Field')
    .map((s) => s.name.value)
}

// Deploy safety (2026-12-09). A server from before that date has no
// `HouseholdPerson.email`, and GraphQL refuses the WHOLE query that asks for
// it. So the e-mail must stay in its own document: if it moved into
// `HouseholdMembers`, the Members page would break while a release deploys.
describe('the e-mail is asked in its own query', () => {
  it('HouseholdMembers does not select email', () => {
    const fields = personFields(HouseholdMembersDocument)
    // Present first: the document is read at all
    expect(fields).toContain('displayName')
    expect(fields).not.toContain('email')
  })

  it('HouseholdMemberEmails selects only the user id and the e-mail', () => {
    expect(personFields(HouseholdMemberEmailsDocument).sort()).toEqual(
      ['email', 'userId'].sort(),
    )
  })
})
