import type {DataLoaderWorker} from '../../graphql/graphql'
import getSignOnURL from '../../graphql/public/mutations/helpers/SAMLHelpers/getSignOnURL'
import getSAMLURLFromEmail from '../getSAMLURLFromEmail'

jest.mock('../../postgres/getKysely')
jest.mock('../../graphql/public/mutations/helpers/SAMLHelpers/getSignOnURL', () => jest.fn())

const ssoDisabled = process.env.AUTH_SSO_DISABLED
const dataLoader = {
  get: () => ({load: async () => ({id: 'acme', metadata: '<xml/>'})})
} as unknown as DataLoaderWorker

beforeEach(() => {
  jest.mocked(getSignOnURL).mockReturnValue('https://idp.example.com/sso')
})

afterEach(() => {
  if (ssoDisabled === undefined) delete process.env.AUTH_SSO_DISABLED
  else process.env.AUTH_SSO_DISABLED = ssoDisabled
})

test.each([undefined, 'false'])('returns the SAML URL when SSO disabled is %s', async (value) => {
  if (value === undefined) delete process.env.AUTH_SSO_DISABLED
  else process.env.AUTH_SSO_DISABLED = value
  expect(await getSAMLURLFromEmail('jane@acme.test', dataLoader)).toBe(
    'https://idp.example.com/sso'
  )
})

test('ignores existing SAML config when SSO is disabled', async () => {
  process.env.AUTH_SSO_DISABLED = 'true'
  expect(await getSAMLURLFromEmail('jane@acme.test', dataLoader)).toBeNull()
})
