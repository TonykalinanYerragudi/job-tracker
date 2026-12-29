// Uses msal-common (installed with msal-browser): it holds MSAL's real authority discovery and issuer check.
import { AuthorityFactory, INetworkModule, Logger, ProtocolMode, StubPerformanceClient } from '@azure/msal-common/browser';

import { environment as development } from './environment';
import { environment as docker } from './environment.docker';
import { environment as production } from './environment.production';

const TENANT_ID = '0139141f-69dc-49bc-8dad-1eb1845f68ce';
const EXPECTED_AUTHORITY = `https://jobtrackertony01.ciamlogin.com/${TENANT_ID}/`;
// What the tenant's metadata document returns as "issuer" (the tenant-ID host, not the name host).
const METADATA_ISSUER = `https://${TENANT_ID}.ciamlogin.com/${TENANT_ID}/v2.0`;

const builds = { development, docker, production };

describe('sign-in settings in every build', () => {
  for (const [name, env] of Object.entries(builds)) {
    it(`${name}: authority has the tenant ID, known authority is the tenant host`, () => {
      expect(env.auth.authority).toBe(EXPECTED_AUTHORITY);
      expect(env.auth.knownAuthorities).toEqual(['jobtrackertony01.ciamlogin.com']);
    });
  }
});

// Runs MSAL's own endpoint discovery, which downloads the metadata document and checks its issuer.
// The network is replaced by a stub that returns a document shaped like the tenant's real one, so the
// test is offline. Before the fix, discovery failed here with endpoints_resolution_error.
describe("MSAL's issuer check", () => {
  function metadataFor(url: string) {
    const base = `https://jobtrackertony01.ciamlogin.com/${TENANT_ID}`;
    expect(url).toContain('/.well-known/openid-configuration');
    return {
      issuer: METADATA_ISSUER,
      authorization_endpoint: `${base}/oauth2/v2.0/authorize`,
      token_endpoint: `${base}/oauth2/v2.0/token`,
      end_session_endpoint: `${base}/oauth2/v2.0/logout`,
      jwks_uri: `${base}/discovery/v2.0/keys`
    };
  }

  const network: INetworkModule = {
    sendGetRequestAsync: async <T>(url: string) => ({ headers: {}, body: metadataFor(url) as T, status: 200 }),
    sendPostRequestAsync: async () => {
      throw new Error('discovery should not POST');
    }
  };

  // Just enough of MSAL's cache for discovery: nothing cached, writes ignored.
  const cache = {
    getAuthorityMetadataByAlias: () => null,
    setAuthorityMetadata: () => undefined,
    generateAuthorityMetadataCacheKey: (key: string) => key,
    getAuthorityMetadata: () => null
  };

  function discover(authority: string, knownAuthorities: string[]) {
    return AuthorityFactory.createDiscoveredInstance(
      authority,
      network,
      cache as never,
      { protocolMode: ProtocolMode.AAD, knownAuthorities, cloudDiscoveryMetadata: '', authorityMetadata: '' },
      new Logger({}),
      'test-correlation-id',
      new StubPerformanceClient()
    );
  }

  for (const [name, env] of Object.entries(builds)) {
    it(`${name}: the configured authority passes the issuer check`, async () => {
      const authority = await discover(env.auth.authority, [...env.auth.knownAuthorities]);
      expect(new URL(authority.authorizationEndpoint).host).toBe('jobtrackertony01.ciamlogin.com');
    });
  }

  it('the old authority without the tenant ID fails (the bug this guards against)', async () => {
    await expect(
      discover('https://jobtrackertony01.ciamlogin.com/', ['jobtrackertony01.ciamlogin.com'])
    ).rejects.toMatchObject({ errorCode: 'endpoints_resolution_error' });
  });
});
