import { lazyTrysteroFactory, secureContextProblem } from './lazyTransport';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('secure page check', () => {
  test('is fine where Web Crypto exists', () => {
    vi.stubGlobal('crypto', { subtle: {} });
    expect(secureContextProblem()).toBeNull();
  });

  test('explains itself on an insecure page, and the factory refuses to open a room', async () => {
    vi.stubGlobal('crypto', { randomUUID: () => 'x' }); // no subtle, as on http://<LAN-IP>
    expect(secureContextProblem()).toMatch(/https/);
    await expect(lazyTrysteroFactory('BCDF')).rejects.toThrow(/secure page/);
  });
});
