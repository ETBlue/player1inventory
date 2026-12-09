import type { DocumentNode } from '@apollo/client'
import { describe, expect, it } from 'vitest'
import {
  HouseholdMemberEmailsDocument,
  HouseholdMembersDocument,
} from '@/generated/graphql'

/**
 * The field names `householdMembers { … }` selects in a document, read from
 * the document's own query text (`loc.source.body`). The web app has no
 * `graphql` types package, so the AST node types are not imported. The
 * selection has no nested object, so the first `}` closes it.
 */
function personFields(document: DocumentNode): string[] {
  const body = document.loc?.source.body ?? ''
  const match = /householdMembers\s*\{([^}]*)\}/.exec(body)
  return (match?.[1] ?? '').split(/\s+/).filter((name) => name !== '')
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
