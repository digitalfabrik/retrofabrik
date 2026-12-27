import type {GraphQLResolveInfo} from 'graphql'
import getUserByOIDCSub from '../../../../postgres/queries/getUserByOIDCSub'
import {getUserByEmail} from '../../../../postgres/queries/getUsersByEmails'
import updateUser from '../../../../postgres/queries/updateUser'
import OIDCServerManager from '../../../../utils/OIDCServerManager'
import type {GQLContext} from '../../../graphql'
import bootstrapNewUser from '../../../mutations/helpers/bootstrapNewUser'
import loginWithOIDC from '../loginWithOIDC'

jest.mock('../../../../postgres/queries/getUserByOIDCSub')
jest.mock('../../../../postgres/queries/getUsersByEmails')
jest.mock('../../../../postgres/queries/updateUser')
jest.mock('../../../../utils/OIDCServerManager')
jest.mock('../../../../utils/getSAMLURLFromEmail', () => jest.fn().mockResolvedValue(null))
jest.mock('../../../../utils/authCookie')
jest.mock('../../../mutations/helpers/bootstrapNewUser', () => jest.fn())
jest.mock('../../../private/mutations/helpers/generateIdenticon', () => ({
  generateIdenticon: jest.fn()
}))

type ExistingUser = NonNullable<Awaited<ReturnType<typeof getUserByEmail>>>

const bossAccount = (identities: object[]) =>
  ({id: 'local|boss', email: 'boss@lab.test', rol: null, identities}) as unknown as ExistingUser

const verifiedLocalIdentity = {type: 'LOCAL', id: 'local|boss', isEmailVerified: true}

const info = {} as GraphQLResolveInfo
const resolve = loginWithOIDC
if (typeof resolve !== 'function') throw new Error('resolver must be a function')

const login = async (claims: {sub: string; email: string; email_verified?: boolean}) => {
  jest.mocked(OIDCServerManager.fetchIDToken).mockResolvedValue({
    iss: 'https://keycloak.example.com/realms/test',
    aud: 'retrofabrik',
    exp: 0,
    ...claims
  })
  const context = {
    dataLoader: {get: () => ({load: async () => []})}
  } as unknown as GQLContext
  const result = await Promise.resolve(
    resolve({}, {code: 'code', invitationToken: '', params: ''}, context, info)
  ).catch((error: unknown) => error)
  return {context, result}
}

beforeEach(() => {
  jest.resetAllMocks()
  jest.mocked(getUserByOIDCSub).mockResolvedValue(null)
  jest.mocked(getUserByEmail).mockResolvedValue(null)
})

test('an unverified email cannot take over the account that has this email', async () => {
  jest.mocked(getUserByEmail).mockResolvedValue(bossAccount([verifiedLocalIdentity]))
  const {context, result} = await login({
    sub: 'mallory',
    email: 'boss@lab.test',
    email_verified: false
  })
  expect(result).toMatchObject({extensions: {code: 'FORBIDDEN'}})
  expect(context.authToken).toBeUndefined()
  expect(updateUser).not.toHaveBeenCalled()
})

test('an email without a verified claim counts as unverified', async () => {
  jest.mocked(getUserByEmail).mockResolvedValue(bossAccount([verifiedLocalIdentity]))
  const {context, result} = await login({sub: 'mallory', email: 'boss@lab.test'})
  expect(result).toMatchObject({extensions: {code: 'FORBIDDEN'}})
  expect(context.authToken).toBeUndefined()
})

test('an unverified email cannot create an account', async () => {
  const {context, result} = await login({
    sub: 'mallory',
    email: 'boss@lab.test',
    email_verified: false
  })
  expect(result).toMatchObject({extensions: {code: 'FORBIDDEN'}})
  expect(context.authToken).toBeUndefined()
  expect(bootstrapNewUser).not.toHaveBeenCalled()
})

test('a verified email cannot enter an account linked to another sub', async () => {
  jest
    .mocked(getUserByEmail)
    .mockResolvedValue(
      bossAccount([verifiedLocalIdentity, {type: 'OIDC', id: 'boss', isEmailVerified: true}])
    )
  const {context, result} = await login({
    sub: 'mallory',
    email: 'boss@lab.test',
    email_verified: true
  })
  expect(result).toMatchObject({extensions: {code: 'FORBIDDEN'}})
  expect(context.authToken).toBeUndefined()
  expect(updateUser).not.toHaveBeenCalled()
})

test('a verified email links the sub to the account that has this email', async () => {
  jest.mocked(getUserByEmail).mockResolvedValue(bossAccount([verifiedLocalIdentity]))
  const {context, result} = await login({
    sub: 'boss',
    email: 'boss@lab.test',
    email_verified: true
  })
  expect(result).toMatchObject({userId: 'local|boss', isNewUser: false})
  expect(context.authToken?.sub).toBe('local|boss')
  const [{identities}] = jest.mocked(updateUser).mock.calls[0]!
  if (!Array.isArray(identities)) throw new Error('identities must be written as an array')
  expect(identities.map((identity) => JSON.parse(String(identity)))).toContainEqual({
    type: 'OIDC',
    id: 'boss',
    isEmailVerified: true
  })
})

test('a linked sub signs in to its own account whatever email the token carries', async () => {
  const mallory = {
    id: 'oidc|mallory',
    email: 'mallory@lab.test',
    rol: null,
    identities: [{type: 'OIDC', id: 'mallory', isEmailVerified: true}]
  } as unknown as ExistingUser
  jest.mocked(getUserByOIDCSub).mockResolvedValue(mallory)
  jest.mocked(getUserByEmail).mockResolvedValue(bossAccount([verifiedLocalIdentity]))
  const {context, result} = await login({
    sub: 'mallory',
    email: 'boss@lab.test',
    email_verified: false
  })
  expect(result).toMatchObject({userId: 'oidc|mallory', isNewUser: false})
  expect(context.authToken?.sub).toBe('oidc|mallory')
  expect(updateUser).not.toHaveBeenCalled()
})
