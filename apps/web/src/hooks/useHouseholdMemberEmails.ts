import { useMemo } from 'react'
import { useHouseholdMemberEmailsQuery } from '@/generated/graphql'
import { useDataMode } from '@/hooks/useDataMode'

/**
 * Each person's e-mail address, by user id (cloud only; an empty map in
 * local mode). Every household role reads it, read only (since 2026-12-09,
 * design guide *Read only, never hidden*).
 *
 * Its own query document (`HouseholdMemberEmails`), not a field of
 * `HouseholdMembers`, on purpose. A server from before 2026-12-09 has no
 * `HouseholdPerson.email`: GraphQL then refuses the WHOLE query that asks for
 * it. Asked here, only this query fails, and the Members page shows the list
 * with no e-mail, as before. That covers the few minutes while a release
 * deploys the web before the server.
 *
 * `no-cache`: both documents read the root field `householdMembers`, whose
 * list is replaced, not merged (`cloudCache.ts`). Written to the cache, this
 * smaller answer would replace the main list and drop its other fields. A
 * `LOCATION` event refetches every active query, this one too.
 */
export function useHouseholdMemberEmails(): ReadonlyMap<string, string> {
  const { mode } = useDataMode()
  const { data } = useHouseholdMemberEmailsQuery({
    skip: mode !== 'cloud',
    fetchPolicy: 'no-cache',
  })
  return useMemo(() => {
    const emails = new Map<string, string>()
    for (const person of data?.householdMembers ?? []) {
      if (person.email) emails.set(person.userId, person.email)
    }
    return emails
  }, [data])
}
