import { joinOrigin, joinUrl } from './HostLobby';

const LAN = 'https://192.168.4.35:7104';

describe('joinOrigin', () => {
  test('a page opened as localhost gets the dev server\'s LAN address, so a phone can reach it', () => {
    for (const hostname of ['localhost', '127.0.0.1', '[::1]']) {
      expect(joinOrigin({ hostname, origin: `https://${hostname}:7104` }, LAN)).toBe(LAN);
    }
  });

  test('a page already opened by LAN address or real hostname keeps its own', () => {
    expect(joinOrigin({ hostname: '192.168.4.35', origin: 'https://192.168.4.35:7104' }, LAN)).toBe('https://192.168.4.35:7104');
    expect(joinOrigin({ hostname: 'quistmas.alexreeser.dev', origin: 'https://quistmas.alexreeser.dev' }, LAN))
      .toBe('https://quistmas.alexreeser.dev');
  });

  test('without a dev LAN address (production, or no network) it is the page\'s own address', () => {
    expect(joinOrigin({ hostname: 'localhost', origin: 'http://localhost:7104' }, undefined)).toBe('http://localhost:7104');
    expect(joinOrigin({ hostname: 'quistmas.alexreeser.dev', origin: 'https://quistmas.alexreeser.dev' }, undefined))
      .toBe('https://quistmas.alexreeser.dev');
  });
});

describe('joinUrl', () => {
  test('puts the code in the join param', () => {
    expect(joinUrl('BCDF', 'https://quistmas.alexreeser.dev')).toBe('https://quistmas.alexreeser.dev/?join=BCDF');
  });
});
