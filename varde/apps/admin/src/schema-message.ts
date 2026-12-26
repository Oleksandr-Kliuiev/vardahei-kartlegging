import {
  CRITERION_LABEL,
  type CriterionRating,
} from '../../../packages/schema/src/template/criteria.js';

/** Presentation only: validation remains in @varde/schema/template/validate. */
export function schemaMessage(message: string): string {
  const missing = /missing (nn|en|nb)/.exec(message);
  if (missing) {
    const languages: Record<string, string> = { nn: 'nynorsk', en: 'engelsk', nb: 'bokmål' };
    return `Tekst på ${languages[missing[1] ?? 'nn']} manglar.`;
  }
  if (/requires (nn|en)/.test(message))
    return 'Vel dei obligatoriske språka: nynorsk, og engelsk for kundeskjema.';
  const criterion =
    /^criterion (ivaretatt|forbetring|manglar) of .+ is over (\d+) characters$/.exec(message);
  if (criterion)
    return `Teksten i «${CRITERION_LABEL[criterion[1] as CriterionRating]}» er for lang: skriv høgst ${criterion[2]} teikn.`;
  if (message.startsWith('criteria belong to a conversation guide'))
    return 'Kriterium for vurderinga høyrer berre til ein samtaleguide.';
  if (message.includes('required_languages must be unique'))
    return 'Vel kvart språk berre éin gong.';
  if (message.includes('duplicate')) return 'ID-en er brukt fleire gonger. Vel ein unik ID.';
  if (message.includes('in its capitals only'))
    return 'To spørsmål har same ID, berre med små eller store bokstavar. Vel ein annan ID.';
  if (message.includes('exactly one role')) return 'Vel nøyaktig eitt spørsmål for rolle.';
  if (message.includes('initials needs exactly one'))
    return 'Skjemaet må ha nøyaktig eitt felt for initialar.';
  if (message.includes('none has no identifier'))
    return 'Eit anonymt skjema skal ikkje ha felt for initialar.';
  if (message.includes('identifier'))
    return 'Feltet for initialar må vere tekst på éi linje, høgst 8 teikn, i fellesdelen.';
  if (message.includes('cycle'))
    return 'Vilkåra for vising viser til kvarandre i ein sirkel. Endre ei tilvising.';
  if (/^finding of .* counts no answer/.test(message))
    return 'Kryss av for svara funnet skal telje.';
  if (message.startsWith('finding'))
    return 'Funnet tel eit svar som ikkje finst lenger. Vel svara på nytt.';
  if (message.startsWith('scenario of')) return 'Kryss av for det rette svaret.';
  if (message.startsWith('choices_from: unknown'))
    return 'Svara er henta frå eit spørsmål som er sletta. Vel eit anna, eller bruk eigne svar.';
  if (message.includes('unknown question'))
    return 'Vilkåret spør etter eit spørsmål som er sletta. Vel eit anna, eller fjern vilkåret.';
  if (message.includes('unknown row'))
    return 'Vilkåret spør etter ei rad som er sletta. Vel ei anna, eller fjern vilkåret.';
  if (message.includes('unknown option'))
    return 'Tilvisinga viser til eit svaralternativ som ikkje finst.';
  if (message.includes('choices_from must'))
    return 'Alternativa må hentast frå eit fleirvalsspørsmål tidlegare i skjemaet.';
  if (message.includes('needs anchor_key'))
    return 'Eit frose spørsmål må ha ein ankernøkkel (anchor_key).';
  if (message.includes('min_choices > max_choices'))
    return 'Minimum tal val kan ikkje vere større enn maksimum.';
  if (message.includes('scale.min must')) return 'Minimum på skalaen må vere mindre enn maksimum.';
  if (message.startsWith('Too small: expected string')) return 'Feltet kan ikkje vere tomt.';
  if (message.startsWith('Too small: expected array')) return 'Legg til minst éin.';
  if (message.startsWith('Invalid string')) return 'Bruk berre bokstavar, tal og understrek.';
  if (message.startsWith('bad var')) return 'Vilkåret viser til eit spørsmål som ikkje finst.';
  return 'Kontroller verdien og formatet i dette feltet.';
}
