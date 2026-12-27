import {sql} from 'kysely'
import {selectUser} from '../select'

const getUserByOIDCSub = async (sub: string) => {
  const user = await selectUser()
    .where(
      sql<boolean>`EXISTS (SELECT 1 FROM unnest("identities") AS identity WHERE identity->>'type' = 'OIDC' AND identity->>'id' = ${sub})`
    )
    .executeTakeFirst()
  return user ?? null
}

export default getUserByOIDCSub
