import type {GraphQLResolveInfo} from 'graphql'
import getKysely from '../../../../postgres/getKysely'
import {getUserByEmail} from '../../../../postgres/queries/getUsersByEmails'
import type {GQLContext} from '../../../graphql'
import processEmailPasswordReset from '../../../mutations/helpers/processEmailPasswordReset'
import emailPasswordReset from '../emailPasswordReset'

jest.mock('../../../../postgres/getKysely')
jest.mock('../../../../postgres/queries/getUsersByEmails')
jest.mock('../../../mutations/helpers/processEmailPasswordReset', () => jest.fn())

const ssoDisabled = process.env.AUTH_SSO_DISABLED

const resolve = emailPasswordReset
if (typeof resolve !== 'function') throw new Error('resolver must be a function')

const reset = () => {
  const context = {
    ip: '127.0.0.1',
    dataLoader: {get: () => ({load: async () => ({id: 'acme', metadata: '<xml/>'})})}
  } as unknown as GQLContext
  return resolve({}, {email: 'jane@acme.test'}, context, {} as GraphQLResolveInfo)
}

beforeEach(() => {
  const query = {
    selectFrom: () => query,
    where: () => query,
    select: () => query,
    executeTakeFirstOrThrow: async () => ({res: false})
  }
  jest.mocked(getKysely).mockReturnValue(query as unknown as ReturnType<typeof getKysely>)
  jest.mocked(processEmailPasswordReset).mockResolvedValue({success: true})
  jest.mocked(getUserByEmail).mockResolvedValue({
    id: 'local|jane',
    email: 'jane@acme.test',
    identities: [{type: 'LOCAL', id: 'local|jane', isEmailVerified: true}]
  } as unknown as Awaited<ReturnType<typeof getUserByEmail>>)
})

afterEach(() => {
  if (ssoDisabled === undefined) delete process.env.AUTH_SSO_DISABLED
  else process.env.AUTH_SSO_DISABLED = ssoDisabled
})

test('SAML config of the email domain blocks the reset', async () => {
  process.env.AUTH_SSO_DISABLED = 'false'
  expect(JSON.stringify(await reset())).toContain('SIGN_IN_WITH_SSO')
  expect(processEmailPasswordReset).not.toHaveBeenCalled()
})

test('leftover SAML config does not block the reset when SSO is disabled', async () => {
  process.env.AUTH_SSO_DISABLED = 'true'
  expect(await reset()).toEqual({success: true, userErrors: []})
  expect(processEmailPasswordReset).toHaveBeenCalledTimes(1)
})
