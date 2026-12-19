import { classifyOrigin, flagEmoji, isFinnishGs1Prefix, lookupCountry } from '../originClassifier';

describe('classifyOrigin', () => {
  it('Suomi -> vihreä + Suomen lippu', () => {
    const r = classifyOrigin({ manufacturingPlacesTags: ['en:finland'] });
    expect(r.zone).toBe('FINLAND');
    expect(r.light).toBe('GREEN');
    expect(r.flag).toBe('🇫🇮');
    expect(r.title).toBe('Valmistusmaa: Suomi');
  });

  it.each([
    ['en:sweden', '🇸🇪'],
    ['en:norway', '🇳🇴'],
    ['en:denmark', '🇩🇰'],
    ['en:iceland', '🇮🇸'],
  ])('Pohjoismaat: %s', (tag, flag) => {
    const r = classifyOrigin({ originsTags: [tag] });
    expect(r.zone).toBe('NORDIC');
    expect(r.light).toBe('GREEN');
    expect(r.flag).toBe(flag);
  });

  it('Eurooppa -> oranssi', () => {
    expect(classifyOrigin({ originsTags: ['en:germany'] })).toMatchObject({ zone: 'EUROPE', light: 'ORANGE' });
    expect(classifyOrigin({ originsTags: ['en:european-union'] })).toMatchObject({ zone: 'EUROPE', flag: '🇪🇺' });
  });

  it('Muu maailma -> punainen', () => {
    expect(classifyOrigin({ originsTags: ['en:thailand'] })).toMatchObject({ zone: 'WORLD', light: 'RED' });
  });

  it('Ei tiedossa -> harmaa', () => {
    const r = classifyOrigin({});
    expect(r).toMatchObject({ zone: 'UNKNOWN', light: 'GREY', title: 'Alkuperämaata ei löytynyt – voit lisätä sen' });
  });

  it('countries_tags (myyntimaa) ei ole valmistusmaa', () => {
    const r = classifyOrigin({ countriesTags: ['en:finland'] });
    expect(r.zone).toBe('UNKNOWN');
    expect(r.soldIn).toEqual(['Suomi']);
    expect(r.detail).toContain('Myynnissä: Suomi');
  });

  it('valmistuspaikka voittaa alkuperän', () => {
    expect(classifyOrigin({ manufacturingPlacesTags: ['en:finland'], originsTags: ['en:brazil'] }).zone).toBe('FINLAND');
  });

  it('useista maista näytetään kaukaisin', () => {
    const r = classifyOrigin({ originsTags: ['en:finland', 'en:china'] });
    expect(r.zone).toBe('WORLD');
    expect(r.title).toBe('Alkuperä: Suomi, Kiina');
  });

  it('manuaalinen pikavalinta voittaa', () => {
    expect(classifyOrigin({ manualZone: 'FINLAND', originsTags: ['en:china'] }).flag).toBe('🇫🇮');
  });

  it('vapaa teksti "Valmistettu Suomessa"', () => {
    expect(classifyOrigin({ manualText: 'Valmistettu Suomessa' }).zone).toBe('FINLAND');
  });

  it('tuntematon tagi ei arvaa maata', () => {
    expect(classifyOrigin({ originsTags: ['en:atlantis'] }).zone).toBe('UNKNOWN');
  });
});

describe('helpers', () => {
  it('flagEmoji', () => {
    expect(flagEmoji('FI')).toBe('🇫🇮');
    expect(flagEmoji('EU')).toBe('🇪🇺');
  });
  it('lookupCountry fi:suomi', () => {
    expect(lookupCountry('fi:suomi')?.code).toBe('FI');
  });
  it('GS1 Finland -etuliite', () => {
    expect(isFinnishGs1Prefix('6412345678907')).toBe(true);
    expect(isFinnishGs1Prefix('4006381333931')).toBe(false);
  });
});

describe('Käyttäjän valitsema maa', () => {
  it('maa voittaa vyöhykkeen ja tietokannan tiedot', () => {
    const r = classifyOrigin({ manualCountry: 'DE', manualZone: 'EUROPE', originsTags: ['en:china'] });
    expect(r.title).toBe('Valmistusmaa: Saksa');
    expect(r.flag).toBe('🇩🇪');
    expect(r.zone).toBe('EUROPE');
    expect(r.source).toBe('manual');
  });

  it('tuntematon koodi -> käytetään vyöhykettä', () => {
    expect(classifyOrigin({ manualCountry: 'XX', manualZone: 'NORDIC' }).zone).toBe('NORDIC');
  });
});
