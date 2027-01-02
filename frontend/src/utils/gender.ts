// Bios consistently use one pronoun set for the person they describe.
const FEMALE_PRONOUNS = /\bshe\b|\bher\b|\bhers\b|\bherself\b|彼女/gi
const MALE_PRONOUNS = /\bhe\b|\bhim\b|\bhis\b|\bhimself\b|彼(?!女|ら)/gi

/** Which pronouns a bio uses, to pick a fitting stand-in picture; 'unknown' when it does not say. */
export function detectGender(bio: string): 'female' | 'male' | 'unknown' {
  const female = (bio.match(FEMALE_PRONOUNS) ?? []).length
  const male = (bio.match(MALE_PRONOUNS) ?? []).length
  if (female > male) return 'female'
  if (male > female) return 'male'
  return 'unknown'
}
