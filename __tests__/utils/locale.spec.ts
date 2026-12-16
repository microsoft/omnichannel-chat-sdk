import Locales from '@microsoft/ocsdk/lib/Common/Locales';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const locale = require('../../src/utils/locale');

describe('Locales', () => {
  it('resolves every nonzero 16-bit language ID to a locale supported by OC SDK', () => {
    const outputs = new Set<string>();
    for (let id = 1; id <= 0xffff; id++) {
      outputs.add(locale.getRegionalLocaleStringFromId(String(id)));
    }

    expect(Array.from(outputs).filter(code => !Locales.supportedLocales.includes(code))).toEqual([]);
  });

  it('locale.getLocaleStringFromId() should return correctly', () => {
    expect(locale.getLocaleStringFromId("1033")).toBe("en-us");
    expect(locale.getLocaleStringFromId(1033)).toBe("en-us");
    expect(locale.getLocaleStringFromId("1133")).toBe("en-us");
    expect(locale.getLocaleStringFromId("1058")).toBe("uk-ua");
    expect(locale.getLocaleStringFromId("")).toBe("en-us");
  });

  it('locale.getLocaleIdFromString() should return correctly', () => {
    expect(locale.getLocaleIdFromString("en-us")).toBe("1033");
    expect(locale.getLocaleIdFromString("en-uus")).toBe("1033");
    expect(locale.getLocaleIdFromString("")).toBe("1033");
    expect(locale.getLocaleIdFromString("zh-cn")).toBe("2052");
  });
});